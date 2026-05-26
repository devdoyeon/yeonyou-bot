const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
} = require('discord.js');

const AFK_CHECK_INTERVAL_MS = 30 * 60 * 1000;

function getAFKCommands() {
  return [
    new SlashCommandBuilder()
      .setName('잠수')
      .setDescription('잠수 상태를 설정하고 활동 체크에서 제외됩니다.')
      .addStringOption(option =>
        option.setName('사유').setDescription('잠수 사유').setRequired(true)
      )
      .addIntegerOption(option =>
        option.setName('일수').setDescription('잠수 기간(일)').setRequired(true)
      )
      .toJSON(),
    new SlashCommandBuilder()
      .setName('잠수목록')
      .setDescription('현재 잠수 중인 유저 명단을 확인합니다.')
      .toJSON(),
    new SlashCommandBuilder()
      .setName('잠수해제')
      .setDescription('잠수 상태를 해제합니다.')
      .addUserOption(option =>
        option
          .setName('유저')
          .setDescription('[관리자 전용] 해제할 유저')
      )
      .toJSON(),
  ];
}

function setupAFKSystem(client, db, afkRoleName) {
  db.prepare(`
    CREATE TABLE IF NOT EXISTS afk_users (
      userId TEXT PRIMARY KEY,
      reason TEXT,
      expiry INTEGER
    )
  `).run();

  const findAfkRole = guild =>
    guild.roles.cache.find(r => r.name === afkRoleName);

  client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand()) return;

    const afkRole = findAfkRole(interaction.guild);

    if (interaction.commandName === '잠수') {
      const reason = interaction.options.getString('사유');
      const days = interaction.options.getInteger('일수');
      const expiry = Date.now() + days * 24 * 60 * 60 * 1000;

      if (!afkRole) {
        return interaction.reply({
          content: `❌ \`@${afkRoleName}\` 역할이 없습니다.`,
          ephemeral: true,
        });
      }

      db.prepare(
        'REPLACE INTO afk_users (userId, reason, expiry) VALUES (?, ?, ?)'
      ).run(interaction.user.id, reason, expiry);
      await interaction.member.roles.add(afkRole);

      const embed = new EmbedBuilder()
        .setTitle('💤 잠수 시작')
        .setDescription(
          `**${interaction.user.username}**님이 자리를 비웁니다.\n**사유:** ${reason}\n**복귀:** <t:${Math.floor(expiry / 1000)}:R>`
        )
        .setColor(0x95a5a6);

      return interaction.reply({ embeds: [embed] });
    }

    if (interaction.commandName === '잠수목록') {
      const rows = db
        .prepare('SELECT * FROM afk_users ORDER BY expiry ASC')
        .all();

      if (rows.length === 0) {
        return interaction.reply({
          content: '현재 잠수 중인 유저가 없습니다.',
          ephemeral: true,
        });
      }

      const embed = new EmbedBuilder()
        .setTitle('🕵️ 현재 잠수 유저 명단')
        .setColor(0x3498db)
        .setDescription(
          rows
            .map(
              row =>
                `• <@${row.userId}>: ${row.reason} (<t:${Math.floor(row.expiry / 1000)}:R>)`
            )
            .join('\n')
        )
        .setTimestamp();

      return interaction.reply({ embeds: [embed] });
    }

    if (interaction.commandName === '잠수해제') {
      const targetUser =
        interaction.options.getUser('유저') || interaction.user;

      if (
        targetUser.id !== interaction.user.id &&
        !interaction.member.permissions.has(PermissionFlagsBits.Administrator)
      ) {
        return interaction.reply({
          content: '❌ 타인의 잠수 해제는 관리자만 가능합니다.',
          ephemeral: true,
        });
      }

      const member = await interaction.guild.members
        .fetch(targetUser.id)
        .catch(() => null);
      const data = db
        .prepare('SELECT * FROM afk_users WHERE userId = ?')
        .get(targetUser.id);

      if (!data && (!member || !member.roles.cache.has(afkRole?.id))) {
        return interaction.reply({
          content: '해당 유저는 현재 잠수 상태가 아닙니다.',
          ephemeral: true,
        });
      }

      db.prepare('DELETE FROM afk_users WHERE userId = ?').run(targetUser.id);
      if (member && afkRole) {
        await member.roles.remove(afkRole).catch(() => null);
      }

      return interaction.reply({
        content: `✅ **${targetUser.username}**님의 잠수 상태가 해제되었습니다.`,
        ephemeral: targetUser.id === interaction.user.id,
      });
    }
  });

  setInterval(async () => {
    const expired = db
      .prepare('SELECT userId FROM afk_users WHERE expiry <= ?')
      .all(Date.now());

    for (const row of expired) {
      for (const guild of client.guilds.cache.values()) {
        const member = await guild.members.fetch(row.userId).catch(() => null);
        const role = findAfkRole(guild);
        if (member && role) {
          await member.roles.remove(role).catch(() => null);
        }
      }
      db.prepare('DELETE FROM afk_users WHERE userId = ?').run(row.userId);
    }
  }, AFK_CHECK_INTERVAL_MS);
}

module.exports = { getAFKCommands, setupAFKSystem };
