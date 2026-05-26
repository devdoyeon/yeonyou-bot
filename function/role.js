const { EmbedBuilder, SlashCommandBuilder } = require('discord.js');

function getRoleCommands() {
  return [
    new SlashCommandBuilder()
      .setName('역할메시지생성')
      .setDescription('역할 안내 메시지를 생성합니다')
      .setDefaultMemberPermissions(8),
    new SlashCommandBuilder()
      .setName('역할연결')
      .setDescription('이모지와 역할을 연결합니다')
      .addStringOption(opt =>
        opt.setName('이모지').setDescription('이모지').setRequired(true)
      )
      .addRoleOption(opt =>
        opt.setName('역할').setDescription('연결할 역할').setRequired(true)
      )
      .setDefaultMemberPermissions(8),
  ].map(cmd => cmd.toJSON());
}

function findReactionRole(db, guildId, messageId, emoji) {
  return db
    .prepare(`
      SELECT roleId FROM reaction_roles
      WHERE guildId = ? AND messageId = ? AND (emoji = ? OR emoji = ?)
    `)
    .get(guildId, messageId, emoji.name, emoji.id);
}

function setupRoleSystem(client, db, { guildId, roleChannelId, defaultRoleName }) {
  db.prepare(`
    CREATE TABLE IF NOT EXISTS reaction_roles (
      guildId TEXT, messageId TEXT, emoji TEXT, roleId TEXT
    )
  `).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS role_message (
      guildId TEXT PRIMARY KEY, messageId TEXT
    )
  `).run();

  client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === '역할메시지생성') {
      const channel = await client.channels.fetch(roleChannelId);
      const existingData = db
        .prepare('SELECT messageId FROM role_message WHERE guildId=?')
        .get(guildId);

      if (existingData) {
        try {
          const oldMsg = await channel.messages.fetch(existingData.messageId);
          if (oldMsg) await oldMsg.delete();
        } catch {
          // 이전 메시지가 없으면 무시
        }
        db.prepare(
          'DELETE FROM reaction_roles WHERE guildId=? AND messageId=?'
        ).run(guildId, existingData.messageId);
      }

      const embed = new EmbedBuilder()
        .setTitle('🎭 역할 선택')
        .setDescription('아래 이모지를 누르면 역할이 지급됩니다.')
        .setColor(0x5865f2);

      const msg = await channel.send({ embeds: [embed] });
      db.prepare(
        'INSERT OR REPLACE INTO role_message (guildId, messageId) VALUES (?, ?)'
      ).run(guildId, msg.id);

      return interaction.reply({
        content: '✅ 새로운 역할 메시지가 생성되었습니다.',
        ephemeral: true,
      });
    }

    if (interaction.commandName === '역할연결') {
      const emojiInput = interaction.options.getString('이모지');
      const role = interaction.options.getRole('역할');
      const emojiMatch = emojiInput.match(/:(\w+):/);
      const emoji = emojiMatch ? emojiMatch[1] : emojiInput;

      const data = db
        .prepare('SELECT * FROM role_message WHERE guildId=?')
        .get(guildId);

      if (!data) {
        return interaction.reply({
          content: '먼저 /역할메시지생성 을 사용하세요.',
          ephemeral: true,
        });
      }

      const channel = await client.channels.fetch(roleChannelId);
      const message = await channel.messages.fetch(data.messageId);

      try {
        await message.react(emojiInput);
      } catch {
        return interaction.reply({
          content:
            '❌ 이모지를 추가할 수 없습니다. 봇이 있는 서버의 이모지인지 확인하세요.',
          ephemeral: true,
        });
      }

      db.prepare(`
        INSERT INTO reaction_roles (guildId, messageId, emoji, roleId)
        VALUES (?, ?, ?, ?)
      `).run(guildId, data.messageId, emoji, role.id);

      return interaction.reply({
        content: `✅ ${emojiInput} → ${role.name} 연결 완료`,
        ephemeral: true,
      });
    }
  });

  client.on('messageReactionAdd', async (reaction, user) => {
    if (user.bot) return;

    if (reaction.partial) {
      try {
        await reaction.fetch();
      } catch (error) {
        console.error('반응 정보 로드 실패:', error);
        return;
      }
    }

    const { message, emoji } = reaction;
    const data = findReactionRole(db, message.guild.id, message.id, emoji);
    if (!data) return;

    try {
      const member = await message.guild.members.fetch(user.id);
      const role = message.guild.roles.cache.get(data.roleId);
      if (!role) return;
      await member.roles.add(role);
    } catch (err) {
      console.error(`역할 지급 실패 (${user.tag}):`, err.message);
    }
  });

  client.on('messageReactionRemove', async (reaction, user) => {
    if (user.bot) return;
    if (reaction.partial) await reaction.fetch().catch(() => null);

    const { message, emoji } = reaction;
    const data = findReactionRole(db, message.guild.id, message.id, emoji);
    if (!data) return;

    try {
      const member = await message.guild.members.fetch(user.id);
      await member.roles.remove(data.roleId);
    } catch (err) {
      console.error(`역할 회수 실패 (${user.tag}):`, err.message);
    }
  });

  client.on('guildMemberAdd', async member => {
    const role = member.guild.roles.cache.find(r => r.name === defaultRoleName);
    if (role) await member.roles.add(role).catch(() => {});
  });
}

module.exports = { setupRoleSystem, getRoleCommands };
