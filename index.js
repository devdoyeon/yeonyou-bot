const {
  Client,
  GatewayIntentBits,
  Partials,
  Routes,
  REST,
  SlashCommandBuilder,
  PermissionFlagsBits,
} = require('discord.js');
const Database = require('better-sqlite3');
const config = require('./config/env');
const { getRoleCommands, setupRoleSystem } = require('./function/role');
const { setupActivitySystem } = require('./function/activity');
const { setupAgeSystem } = require('./function/age');
const { getSayCommands, setupSaySystem } = require('./function/say');
const { getAFKCommands, setupAFKSystem } = require('./function/afk');
const { getMCCommands, setupMCSystem } = require('./function/minecraftSV');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions,
  ],
  partials: [
    Partials.Message,
    Partials.Reaction,
    Partials.User,
    Partials.Channel,
  ],
});

const db = new Database(config.databasePath);

client.once('ready', async () => {
  console.log(`✅ 로그인 완료: ${client.user.tag}`);

  setupRoleSystem(client, db, {
    guildId: config.guildId,
    roleChannelId: config.channels.role,
    defaultRoleName: config.roles.defaultName,
  });

  setupActivitySystem(client, db, {
    activityChannelId: config.channels.activity,
    afkRoleName: config.roles.afkName,
  });

  setupAgeSystem(client, db, {
    ageChannelId: config.channels.age,
    roleAdult: config.roles.adult,
    roleMinor: config.roles.minor,
  });

  setupSaySystem(client);
  setupAFKSystem(client, db, config.roles.afkName);
  setupMCSystem(client);

  const commands = [
    ...getRoleCommands(),
    ...getSayCommands(),
    ...getAFKCommands(),
    ...getMCCommands(),
    new SlashCommandBuilder()
      .setName('stats')
      .setDescription('활동 통계를 확인합니다')
      .addUserOption(option =>
        option.setName('user').setDescription('조회할 유저').setRequired(false)
      )
      .toJSON(),
    new SlashCommandBuilder()
      .setName('비활성유저확인')
      .setDescription('최근 72시간 동안 활동이 없는 유저 목록을 확인합니다.')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .toJSON(),
    new SlashCommandBuilder()
      .setName('rank')
      .setDescription('서버 활동 랭킹 TOP 10을 확인합니다.')
      .toJSON(),
    new SlashCommandBuilder()
      .setName('연령설정')
      .setDescription('성인/미성년자 역할 선택 메시지를 생성합니다.')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .toJSON(),
  ];

  try {
    const rest = new REST({ version: '10' }).setToken(config.token);
    await rest.put(
      Routes.applicationGuildCommands(config.clientId, config.guildId),
      { body: commands }
    );
    console.log('🚀 모든 슬래시 명령어 등록 완료');
  } catch (error) {
    console.error('❌ 명령어 등록 중 오류 발생:', error);
  }
});

client.login(config.token);
