const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} = require('discord.js');
const { exec, spawn } = require('child_process');
const path = require('path');
const net = require('net');
const config = require('../config/env');

const batchPath = path.join(__dirname, '../batch/minecraftServer');
const { host: mcHost, port: mcPort, serverPath } = config.minecraft;

const spawnEnv = {
  ...process.env,
  MINECRAFT_SERVER_PATH: serverPath,
};

function checkMinecraftPort() {
  return new Promise(resolve => {
    const socket = new net.Socket();
    socket.setTimeout(2000);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(mcPort, mcHost);
  });
}

function getMCCommands() {
  return [
    new SlashCommandBuilder()
      .setName('마크서버')
      .setDescription('마인크래프트 서버 제어 및 상태 확인')
      .toJSON(),
  ];
}

function setupMCSystem(client) {
  client.on('interactionCreate', async interaction => {
    if (
      interaction.isChatInputCommand() &&
      interaction.commandName === '마크서버'
    ) {
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('mc_on')
          .setLabel('서버 가동 🚀')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('mc_off')
          .setLabel('서버 종료 🛑')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId('mc_status')
          .setLabel('상태 확인 🔍')
          .setStyle(ButtonStyle.Primary)
      );

      const embed = new EmbedBuilder()
        .setTitle('⛏️ 마인크래프트 서버 관리 콘솔')
        .setDescription('버튼을 눌러 서버를 관리하거나 상태를 확인하세요.')
        .setColor(0x2ecc71)
        .setTimestamp();

      return interaction.reply({ embeds: [embed], components: [row] });
    }

    if (!interaction.isButton()) return;

    const userName =
      interaction.user.globalName || interaction.user.username;

    if (interaction.customId === 'mc_on') {
      await interaction.message.delete().catch(() => {});
      spawn('cmd.exe', ['/c', 'start', 'on.bat'], {
        cwd: batchPath,
        shell: true,
        env: spawnEnv,
      });
      await interaction.channel.send(
        `🚀 **${userName}** 님이 서버 가동을 시작했습니다! 로딩 중... ⏳`
      );

      let checkCount = 0;
      const checkInterval = setInterval(async () => {
        if (await checkMinecraftPort()) {
          clearInterval(checkInterval);
          await interaction.channel.send(
            `✨ **마인크래프트 서버 가동이 완료되었습니다!** 🎮 @everyone`
          );
          return;
        }
        if (++checkCount >= 30) {
          clearInterval(checkInterval);
          await interaction.channel.send(
            '⚠️ **서버 가동 시간이 너무 길어지고 있습니다.**'
          );
        }
      }, 10000);
      return;
    }

    if (interaction.customId === 'mc_off') {
      exec('off.bat', { cwd: batchPath, env: spawnEnv }, () => {
        setTimeout(async () => {
          const isClosed = !(await checkMinecraftPort());
          if (isClosed) {
            await interaction.message.delete().catch(() => {});
            await interaction.channel.send(
              `💤 **${userName}** 님이 서버를 안전하게 종료했습니다. 🔌`
            );
          } else {
            await interaction.reply({
              content:
                '❌ **서버가 아직 응답 중입니다.**\n월드 저장 중일 수 있으니 잠시 후 다시 시도해 주세요.',
              ephemeral: true,
            });
          }
        }, 10000);
      });
      return;
    }

    if (interaction.customId === 'mc_status') {
      await interaction.message.delete().catch(() => {});
      const isOnline = await checkMinecraftPort();
      const statusText = isOnline
        ? '🟢 **연유 마크 서버는 현재 가동 중입니다!**'
        : '🔴 **연유 마크 서버는 현재 닫혀 있습니다.**';

      await interaction.channel.send(
        `🔍 **${userName}** 님이 서버 상태를 확인하셨습니다.\n${statusText}`
      );
    }
  });
}

module.exports = { getMCCommands, setupMCSystem };
