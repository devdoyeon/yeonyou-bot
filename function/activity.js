const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const { formatDuration, formatRelativeTime } = require('../utils/format');

const INACTIVE_HOURS = 72;
const REFRESH_COOLDOWN_MS = 30_000;

function enrichUsers(users, voiceJoinTimes) {
  return users
    .map(u => {
      let totalVoice = u.voiceTime || 0;
      if (voiceJoinTimes.has(u.userId)) {
        totalVoice += Math.floor(
          (Date.now() - voiceJoinTimes.get(u.userId)) / 1000
        );
      }
      return {
        ...u,
        score: (u.messages || 0) + totalVoice,
        totalVoice,
      };
    })
    .sort((a, b) => b.score - a.score);
}

async function buildRankingDescription(guild, enriched) {
  let description = '';
  for (let i = 0; i < enriched.length && i < 10; i++) {
    const member = await guild.members.fetch(enriched[i].userId).catch(() => null);
    if (!member) continue;
    const rank =
      i === 0 ? '👑 ' : i === 1 ? '🥈 ' : i === 2 ? '🥉 ' : `${i + 1}. `;
    description += `${rank}**${member.displayName}**\n💬 ${enriched[i].messages} | 🎤 ${formatDuration(enriched[i].totalVoice)}\n\n`;
  }
  return description || '순위를 표시할 수 없습니다.';
}

function buildRankingEmbed(description, footer) {
  const embed = new EmbedBuilder()
    .setTitle('🏆 서버 활동 랭킹 (TOP 10)')
    .setDescription(description)
    .setColor(0xf1c40f)
    .setTimestamp();
  if (footer) embed.setFooter({ text: footer });
  return embed;
}

function setupActivitySystem(client, db, { activityChannelId, afkRoleName }) {
  let leaderboardMessageId = null;
  let lastRankMessageId = null;
  const voiceJoinTimes = new Map();
  const refreshCooldowns = new Map();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS users (
      userId TEXT,
      guildId TEXT,
      messages INTEGER DEFAULT 0,
      voiceTime INTEGER DEFAULT 0,
      lastActivity INTEGER DEFAULT 0,
      PRIMARY KEY (userId, guildId)
    )
  `).run();

  async function createPersonalStatsEmbed(member) {
    let user = db
      .prepare('SELECT * FROM users WHERE userId=? AND guildId=?')
      .get(member.id, member.guild.id);

    if (!user) {
      db.prepare(
        'INSERT INTO users (userId, guildId, lastActivity) VALUES (?, ?, ?)'
      ).run(member.id, member.guild.id, 0);
      user = { messages: 0, voiceTime: 0, lastActivity: 0 };
    }

    let totalVoice = user.voiceTime || 0;
    if (voiceJoinTimes.has(member.id)) {
      totalVoice += Math.floor(
        (Date.now() - voiceJoinTimes.get(member.id)) / 1000
      );
    }

    return new EmbedBuilder()
      .setTitle(`📊 ${member.displayName} 활동 통계`)
      .setThumbnail(member.user.displayAvatarURL({ dynamic: true }))
      .setColor(0x3498db)
      .addFields(
        { name: '💬 메시지', value: `${user.messages || 0}개`, inline: true },
        {
          name: '🎤 음성 시간',
          value: formatDuration(totalVoice),
          inline: true,
        },
        {
          name: '🕒 마지막 활동',
          value: formatRelativeTime(user.lastActivity),
          inline: true,
        }
      )
      .setTimestamp();
  }

  async function createInactiveEmbed(guild, afkRoleName) {
    const cutoff = Date.now() - INACTIVE_HOURS * 60 * 60 * 1000;
    const ghostRole = guild.roles.cache.find(r => r.name === afkRoleName);

    let allMembers;
    try {
      allMembers = await guild.members.fetch({ time: 60_000 });
    } catch {
      allMembers = guild.members.cache;
    }

    const dbUsers = db
      .prepare('SELECT * FROM users WHERE guildId = ?')
      .all(guild.id);
    const dbUserMap = new Map(dbUsers.map(u => [u.userId, u]));
    const inactiveList = [];

    for (const [memberId, member] of allMembers) {
      if (member.user.bot) continue;
      if (ghostRole && member.roles.cache.has(ghostRole.id)) continue;

      const dbData = dbUserMap.get(memberId);
      if (!dbData || dbData.lastActivity < cutoff) {
        inactiveList.push({
          name: member.displayName,
          lastTime:
            !dbData || !dbData.lastActivity
              ? '활동 기록 없음'
              : formatRelativeTime(dbData.lastActivity),
        });
      }
    }

    const description =
      inactiveList.length === 0
        ? null
        : inactiveList
            .slice(0, 20)
            .map(u => `• **${u.name}** (${u.lastTime})`)
            .join('\n') +
          (inactiveList.length > 20
            ? `\n...외 ${inactiveList.length - 20}명 더 있음`
            : '');

    return new EmbedBuilder()
      .setTitle('🕵️ 실시간 비활성 유저 명단')
      .setDescription(
        inactiveList.length === 0
          ? '✅ 모든 유저가 활발히 활동 중입니다!'
          : description
      )
      .setColor(inactiveList.length === 0 ? 0x2ecc71 : 0xe74c3c)
      .setFooter({ text: `${INACTIVE_HOURS}시간 동안 활동이 없는 유저 목록입니다.` })
      .setTimestamp();
  }

  async function sendOrUpdateLeaderboard(guild) {
    try {
      const channel = await client.channels.fetch(activityChannelId);
      if (!channel) return;

      const users = db
        .prepare('SELECT * FROM users WHERE guildId=?')
        .all(guild.id);
      if (!users.length) return;

      const description = await buildRankingDescription(
        guild,
        enrichUsers(users, voiceJoinTimes)
      );
      const embed = buildRankingEmbed(description);
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('leaderboard_refresh')
          .setLabel('🔄 새로고침')
          .setStyle(ButtonStyle.Success)
      );

      if (leaderboardMessageId) {
        const msg = await channel.messages
          .fetch(leaderboardMessageId)
          .catch(() => null);
        if (msg) {
          await msg.edit({ embeds: [embed], components: [row] });
          return;
        }
      }

      const sentMsg = await channel.send({ embeds: [embed], components: [row] });
      leaderboardMessageId = sentMsg.id;
    } catch (err) {
      console.error('리더보드 업데이트 오류:', err);
    }
  }

  client.on('interactionCreate', async interaction => {
    if (interaction.isButton() && interaction.customId === 'leaderboard_refresh') {
      await interaction.deferUpdate();
      const users = db
        .prepare('SELECT * FROM users WHERE guildId=?')
        .all(interaction.guild.id);
      const description = await buildRankingDescription(
        interaction.guild,
        enrichUsers(users, voiceJoinTimes)
      );
      const embed = buildRankingEmbed(
        description,
        '채팅 1회 = 1점, 음성 1초 = 1점으로 계산됩니다.'
      );
      return interaction.editReply({ embeds: [embed] });
    }

    if (interaction.isButton() && interaction.customId === 'inactive_refresh') {
      const now = Date.now();
      const lastUsed = refreshCooldowns.get(interaction.user.id) || 0;
      if (now < lastUsed + REFRESH_COOLDOWN_MS) {
        const timeLeft = Math.ceil((lastUsed + REFRESH_COOLDOWN_MS - now) / 1000);
        return interaction.reply({
          content: `⚠️ 새로고침은 ${timeLeft}초 뒤에 다시 가능합니다.`,
          ephemeral: true,
        });
      }
      refreshCooldowns.set(interaction.user.id, now);
      await interaction.deferUpdate();
      const embed = await createInactiveEmbed(interaction.guild, afkRoleName);
      return interaction.editReply({ embeds: [embed] });
    }

    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === 'rank') {
      await interaction.deferReply();

      if (lastRankMessageId) {
        const oldMsg = await interaction.channel.messages
          .fetch(lastRankMessageId)
          .catch(() => null);
        if (oldMsg) await oldMsg.delete().catch(() => null);
      }

      const users = db
        .prepare('SELECT * FROM users WHERE guildId=?')
        .all(interaction.guild.id);

      if (!users.length) {
        return interaction.editReply('📊 데이터가 없습니다.');
      }

      const description = await buildRankingDescription(
        interaction.guild,
        enrichUsers(users, voiceJoinTimes)
      );
      const embed = buildRankingEmbed(description, '채팅 1회 = 1점, 음성 1초 = 1점');
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('leaderboard_refresh')
          .setLabel('🔄 새로고침')
          .setStyle(ButtonStyle.Success)
      );

      const sentMsg = await interaction.editReply({
        embeds: [embed],
        components: [row],
      });
      lastRankMessageId = sentMsg.id;
      return;
    }

    if (interaction.commandName === 'stats') {
      const targetUser =
        interaction.options.getUser('user') || interaction.user;
      const member = await interaction.guild.members
        .fetch(targetUser.id)
        .catch(() => null);

      if (!member) {
        return interaction.reply({
          content: '유저를 찾을 수 없습니다.',
          ephemeral: true,
        });
      }

      const embed = await createPersonalStatsEmbed(member);
      return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (interaction.commandName === '비활성유저확인') {
      await interaction.deferReply();
      const embed = await createInactiveEmbed(interaction.guild, afkRoleName);
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('inactive_refresh')
          .setLabel('🔄 새로고침')
          .setStyle(ButtonStyle.Success)
      );
      return interaction.editReply({ embeds: [embed], components: [row] });
    }
  });

  client.on('messageCreate', message => {
    if (message.author.bot || !message.guild) return;
    db.prepare(`
      INSERT INTO users (userId, guildId, messages, lastActivity)
      VALUES (?, ?, 1, ?)
      ON CONFLICT(userId, guildId) DO UPDATE SET
        messages = messages + 1,
        lastActivity = excluded.lastActivity
    `).run(message.author.id, message.guild.id, Date.now());
  });

  client.on('voiceStateUpdate', (oldState, newState) => {
    const member = newState.member || oldState.member;
    if (!member || member.user.bot) return;

    const { id: userId, guild } = member;

    if (!oldState.channelId && newState.channelId) {
      voiceJoinTimes.set(userId, Date.now());
      db.prepare(`
        INSERT INTO users (userId, guildId, lastActivity)
        VALUES (?, ?, ?)
        ON CONFLICT(userId, guildId) DO UPDATE SET lastActivity = excluded.lastActivity
      `).run(userId, guild.id, Date.now());
      return;
    }

    if (oldState.channelId && !newState.channelId) {
      const joinTime = voiceJoinTimes.get(userId);
      if (!joinTime) return;

      const duration = Math.floor((Date.now() - joinTime) / 1000);
      db.prepare(`
        UPDATE users SET voiceTime = voiceTime + ?, lastActivity = ?
        WHERE userId = ? AND guildId = ?
      `).run(duration, Date.now(), userId, guild.id);
      voiceJoinTimes.delete(userId);
      sendOrUpdateLeaderboard(guild);
    }
  });
}

module.exports = { setupActivitySystem };
