require('dotenv').config();

function required(key) {
  const value = process.env[key];
  if (!value) {
    throw new Error(
      `환경 변수 ${key}가 설정되지 않았습니다. .env.example을 참고해 .env를 작성하세요.`
    );
  }
  return value;
}

module.exports = {
  token: required('DISCORD_TOKEN'),
  clientId: required('DISCORD_CLIENT_ID'),
  guildId: required('DISCORD_GUILD_ID'),
  ownerId: required('BOT_OWNER_ID'),
  channels: {
    role: required('CHANNEL_ROLE'),
    activity: required('CHANNEL_ACTIVITY'),
    age: required('CHANNEL_AGE'),
  },
  roles: {
    adult: required('ROLE_ADULT'),
    minor: required('ROLE_MINOR'),
    defaultName: process.env.DEFAULT_ROLE_NAME || '쫄따구',
    afkName: process.env.AFK_ROLE_NAME || '잠수',
  },
  minecraft: {
    host: process.env.MC_HOST || '127.0.0.1',
    port: parseInt(process.env.MC_PORT || '25565', 10),
    serverPath: required('MINECRAFT_SERVER_PATH'),
  },
  databasePath: process.env.DATABASE_PATH || './activity.db',
};
