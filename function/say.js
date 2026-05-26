const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
} = require('discord.js');
const config = require('../config/env');

function getSayCommands() {
  return [
    new SlashCommandBuilder()
      .setName('전송')
      .setDescription('봇 제작자 전용: 특정 채널에 메시지를 보냅니다.')
      .addChannelOption(option =>
        option
          .setName('채널')
          .setDescription('메시지를 보낼 채널')
          .addChannelTypes(ChannelType.GuildText)
          .setRequired(true)
      )
      .addStringOption(option =>
        option
          .setName('내용')
          .setDescription('보낼 메시지 내용')
          .setRequired(true)
      )
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .toJSON(),
  ];
}

function setupSaySystem(client) {
  client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== '전송') {
      return;
    }

    if (interaction.user.id !== config.ownerId) {
      return interaction.reply({
        content: '🚫 이 명령어는 봇 제작자만 사용할 수 있습니다.',
        ephemeral: true,
      });
    }

    const targetChannel = interaction.options.getChannel('채널');
    const content = interaction.options.getString('내용');

    try {
      await targetChannel.send(content);
      await interaction.reply({
        content: `✅ <#${targetChannel.id}> 채널에 메시지를 보냈습니다.`,
        ephemeral: true,
      });
    } catch (error) {
      console.error('[Say Error]:', error);
      await interaction.reply({
        content: '❌ 메시지 전송 실패. 봇의 채널 권한을 확인해주세요.',
        ephemeral: true,
      });
    }
  });
}

module.exports = { getSayCommands, setupSaySystem };
