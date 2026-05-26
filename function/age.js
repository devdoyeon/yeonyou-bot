const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} = require('discord.js');

function setupAgeSystem(client, db, { ageChannelId, roleAdult, roleMinor }) {
  db.prepare(`
    CREATE TABLE IF NOT EXISTS age_verify (
      userId TEXT PRIMARY KEY,
      ageGroup TEXT,
      verifiedAt INTEGER
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS age_config (
      key TEXT PRIMARY KEY,
      value TEXT
    )
  `).run();

  async function sendOrUpdateAgeMessage(guild) {
    try {
      const channel = await client.channels.fetch(ageChannelId).catch(() => null);
      if (!channel) {
        console.error('❌ 연령 설정 채널을 찾을 수 없습니다.');
        return;
      }

      const embed = new EmbedBuilder()
        .setTitle('🔞 성인 / 🧒 미성년자 역할 선택')
        .setDescription(
          '본인의 연령대에 맞는 버튼을 클릭해주세요.\n\n' +
            '🔞 **성인 (20세 이상)**\n' +
            '🧒 **미성년자 (19세 이하)**\n\n' +
            '⚠️ **주의**: 이미 역할을 보유 중인 경우 변경이 불가능합니다.'
        )
        .setColor(0x2b2d31)
        .setFooter({
          text: '역할을 잘못 선택하여 삭제된 경우 다시 선택할 수 있습니다.',
        })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('age_adult')
          .setLabel('성인')
          .setEmoji('🔞')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('age_minor')
          .setLabel('미성년자')
          .setEmoji('🧒')
          .setStyle(ButtonStyle.Secondary)
      );

      const savedMsgId = db
        .prepare('SELECT value FROM age_config WHERE key = ?')
        .get('last_msg_id');

      if (savedMsgId) {
        const msg = await channel.messages.fetch(savedMsgId.value).catch(() => null);
        if (msg) {
          await msg.edit({ embeds: [embed], components: [row] });
          return;
        }
      }

      const sentMsg = await channel.send({ embeds: [embed], components: [row] });
      db.prepare(
        'INSERT OR REPLACE INTO age_config (key, value) VALUES (?, ?)'
      ).run('last_msg_id', sentMsg.id);
    } catch (err) {
      console.error('연령 메시지 업데이트 오류:', err);
    }
  }

  client.once('ready', () => {
    const guild = client.guilds.cache.first();
    if (guild) sendOrUpdateAgeMessage(guild);
  });

  client.on('interactionCreate', async interaction => {
    if (
      interaction.isChatInputCommand() &&
      interaction.commandName === '연령설정'
    ) {
      if (
        !interaction.member.permissions.has(PermissionFlagsBits.Administrator)
      ) {
        return interaction.reply({
          content: '❌ 관리자 권한이 필요합니다.',
          ephemeral: true,
        });
      }
      await sendOrUpdateAgeMessage(interaction.guild);
      return interaction.reply({
        content: '✅ 연령 설정 대시보드를 최신화했습니다.',
        ephemeral: true,
      });
    }

    if (
      !interaction.isButton() ||
      (interaction.customId !== 'age_adult' && interaction.customId !== 'age_minor')
    ) {
      return;
    }

    const member = interaction.member;
    const hasAdultRole = member.roles.cache.has(roleAdult);
    const hasMinorRole = member.roles.cache.has(roleMinor);
    const existingRecord = db
      .prepare('SELECT * FROM age_verify WHERE userId = ?')
      .get(member.id);

    if (existingRecord && (hasAdultRole || hasMinorRole)) {
      const groupName =
        existingRecord.ageGroup === 'ADULT' ? '성인' : '미성년자';
      return interaction.reply({
        content: `❌ 이미 **${groupName}** 역할을 보유하고 있습니다.\n변경이 필요하면 관리자에게 문의해주세요.`,
        ephemeral: true,
      });
    }

    const isAdult = interaction.customId === 'age_adult';
    const ageGroup = isAdult ? 'ADULT' : 'MINOR';
    const targetRoleId = isAdult ? roleAdult : roleMinor;

    try {
      await member.roles.add(targetRoleId);
      db.prepare(`
        INSERT INTO age_verify (userId, ageGroup, verifiedAt)
        VALUES (?, ?, ?)
        ON CONFLICT(userId) DO UPDATE SET ageGroup = ?, verifiedAt = ?
      `).run(member.id, ageGroup, Date.now(), ageGroup, Date.now());

      return interaction.reply({
        content: `✅ **${isAdult ? '성인' : '미성년자'}** 역할이 부여되었습니다.`,
        ephemeral: true,
      });
    } catch (error) {
      console.error(error);
      return interaction.reply({
        content: '❌ 역할 부여에 실패했습니다. 봇의 권한 순위를 확인해주세요.',
        ephemeral: true,
      });
    }
  });
}

module.exports = { setupAgeSystem };
