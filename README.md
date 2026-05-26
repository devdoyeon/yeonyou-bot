# yeonyou-bot

Discord.js v14 기반의 **단일 서버(Guild) 전용** 커뮤니티 관리 봇입니다.  
역할 부여, 활동 통계, 연령 인증, 잠수(AFK), 마인크래프트 서버 원격 제어 등의 기능을 모듈별로 분리해 구현했습니다.

> 이 문서는 사람·AI 모두가 프로젝트를 빠르게 파악할 수 있도록 작성되었습니다.  
> 코드 수정 전 이 README와 `config/env.js`, `index.js`의 `setup*` 호출 순서를 먼저 확인하세요.

---

## 목차

1. [기술 스택](#기술-스택)
2. [프로젝트 구조](#프로젝트-구조)
3. [실행 흐름 (아키텍처)](#실행-흐름-아키텍처)
4. [환경 변수](#환경-변수)
5. [데이터베이스 (SQLite)](#데이터베이스-sqlite)
6. [기능 모듈 상세](#기능-모듈-상세)
7. [슬래시 명령어 전체 목록](#슬래시-명령어-전체-목록)
8. [Discord Gateway 설정](#discord-gateway-설정)
9. [마인크래프트 서버 연동](#마인크래프트-서버-연동)
10. [설치 및 실행](#설치-및-실행)
11. [확장 / 수정 시 참고](#확장--수정-시-참고)

---

## 기술 스택

| 항목 | 사용 |
|------|------|
| 런타임 | Node.js |
| Discord API | `discord.js` ^14 |
| DB | `better-sqlite3` (파일: `activity.db` 기본) |
| 설정 | `dotenv` → `config/env.js`에서 일괄 로드 |
| OS 연동 (MC) | Windows `batch` + `child_process` |

---

## 프로젝트 구조

```
yeonyou-bot/
├── index.js                 # 엔트리: Client 생성, DB 연결, 모듈 초기화, 슬래시 명령 등록
├── config/
│   └── env.js               # .env 로드 및 필수값 검증, config 객체 export
├── function/                # 기능별 모듈 (각각 setup* + 일부 get*Commands)
│   ├── role.js              # 이모지 반응 역할 + 신규 멤버 기본 역할
│   ├── activity.js          # 활동 추적, 랭킹, 비활성 유저
│   ├── age.js               # 성인/미성년 역할 버튼
│   ├── afk.js               # 잠수 역할·기간 관리
│   ├── say.js               # 제작자 전용 메시지 전송
│   └── minecraftSV.js       # 마크 서버 on/off/상태 (Windows 전용)
├── utils/
│   └── format.js            # 시간 포맷 유틸 (formatDuration, formatRelativeTime)
├── batch/
│   └── minecraftServer/
│       ├── on.bat           # MINECRAFT_SERVER_PATH로 이동 후 run.bat 실행
│       └── off.bat          # 25565 포트 LISTENING PID 강제 종료
├── .env                     # 비밀값 (Git 제외)
├── .env.example             # 템플릿
├── activity.db              # 런타임 생성 (Git 제외)
└── package.json
```

### 모듈 패턴

각 `function/*.js` 파일은 대체로 아래 패턴을 따릅니다.

| export | 역할 |
|--------|------|
| `getXxxCommands()` | `SlashCommandBuilder` 배열 → `index.js`에서 REST API로 등록 |
| `setupXxxSystem(client, db?, config?)` | `client.on(...)` 이벤트 리스너 등록 |

`index.js`는 **명령어 정의를 모듈과 중앙에서 나눕니다.**

- 모듈이 제공: `역할*`, `전송`, `잠수*`, `마크서버`
- `index.js`가 직접 정의: `stats`, `비활성유저확인`, `rank`, `연령설정`

`activity.js`·`age.js`는 명령 핸들러가 모듈 내부에 있고, 명령 JSON만 `index.js`에서 등록합니다.

---

## 실행 흐름 (아키텍처)

```
시작
  │
  ├─ require('dotenv')  ← config/env.js
  ├─ new Client({ intents, partials })
  ├─ new Database(config.databasePath)   // 단일 DB 인스턴스, 모든 모듈 공유
  │
  └─ client.once('ready')
        ├─ setupRoleSystem(client, db, { guildId, roleChannelId, defaultRoleName })
        ├─ setupActivitySystem(client, db, { activityChannelId, afkRoleName })
        ├─ setupAgeSystem(client, db, { ageChannelId, roleAdult, roleMinor })
        ├─ setupSaySystem(client)
        ├─ setupAFKSystem(client, db, afkRoleName)
        ├─ setupMCSystem(client)
        │
        └─ REST.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands })
              // 길드 단위 슬래시 명령 일괄 등록 (기존 길드 명령 덮어씀)

client.login(config.token)
```

**중요:** 모든 모듈이 같은 `client`에 `interactionCreate`, `messageCreate` 등을 **각자 등록**합니다.  
명령 이름·`customId`·이벤트 타입으로 분기하므로, 새 핸들러 추가 시 **이름 충돌**에 주의하세요.

---

## 환경 변수

`.env.example`을 복사해 `.env`를 만듭니다. `config/env.js`에서 필수값 누락 시 **즉시 throw**합니다.

| 변수 | 설명 |
|------|------|
| `DISCORD_TOKEN` | 봇 토큰 |
| `DISCORD_CLIENT_ID` | Application ID |
| `DISCORD_GUILD_ID` | 명령 등록·운영 대상 서버 ID |
| `BOT_OWNER_ID` | `/전송` 명령만 사용 가능한 Discord User ID |
| `CHANNEL_ROLE` | 역할 선택 임베드가 올라갈 채널 ID |
| `CHANNEL_ACTIVITY` | (옵션) 음성 종료 시 리더보드 자동 갱신 채널 ID |
| `CHANNEL_AGE` | 연령 인증 버튼 메시지 채널 ID |
| `ROLE_ADULT` | 성인 역할 ID |
| `ROLE_MINOR` | 미성년자 역할 ID |
| `DEFAULT_ROLE_NAME` | 신규 가입 시 자동 부여할 역할 **이름** (기본: `쫄따구`) |
| `AFK_ROLE_NAME` | 잠수 역할 **이름** (기본: `잠수`) |
| `MINECRAFT_SERVER_PATH` | 마크 서버 폴더 (Windows 경로, `run.bat` 존재) |
| `MC_HOST` | 포트 체크 호스트 (기본 `127.0.0.1`) |
| `MC_PORT` | 포트 (기본 `25565`) |
| `DATABASE_PATH` | SQLite 파일 경로 (기본 `./activity.db`) |

---

## 데이터베이스 (SQLite)

단일 파일(`DATABASE_PATH`)에 모든 테이블이 존재합니다. 모듈 초기화 시 `CREATE TABLE IF NOT EXISTS`로 스키마를 보장합니다.

### `users` — 활동 통계 (`activity.js`)

| 컬럼 | 타입 | 설명 |
|------|------|------|
| `userId` | TEXT | Discord User ID |
| `guildId` | TEXT | Guild ID |
| `messages` | INTEGER | 메시지 수 (기본 0) |
| `voiceTime` | INTEGER | 누적 음성 시간(초) |
| `lastActivity` | INTEGER | 마지막 활동 Unix ms |
| **PK** | | `(userId, guildId)` |

**점수 공식:** `score = messages + voiceTime` (음성 중인 시간은 메모리 `Map`으로 실시간 가산)

### `reaction_roles` / `role_message` — 반응 역할 (`role.js`)

**reaction_roles**

| 컬럼 | 설명 |
|------|------|
| `guildId`, `messageId`, `emoji`, `roleId` | 이모지(이름 또는 ID) ↔ 역할 매핑 |

**role_message**

| 컬럼 | 설명 |
|------|------|
| `guildId` (PK) | 서버당 역할 안내 메시지 1개 |
| `messageId` | 해당 메시지 ID |

### `age_verify` / `age_config` — 연령 인증 (`age.js`)

**age_verify:** `userId`(PK), `ageGroup` (`ADULT`|`MINOR`), `verifiedAt`

**age_config:** `key`(PK), `value` — 예: `last_msg_id` = 연령 버튼 메시지 ID

### `afk_users` — 잠수 (`afk.js`)

| 컬럼 | 설명 |
|------|------|
| `userId` (PK) | 유저 ID |
| `reason` | 사유 |
| `expiry` | 만료 시각 Unix ms |

---

## 기능 모듈 상세

### 1. 역할 시스템 — `function/role.js`

**목적:** 이모지 반응으로 역할 지급/회수, 신규 멤버 기본 역할.

| 슬래시 명령 | 권한 | 동작 |
|-------------|------|------|
| `/역할메시지생성` | Administrator (8) | `CHANNEL_ROLE`에 임베드 전송. 기존 메시지·연결 DB 삭제 후 재생성 |
| `/역할연결` | Administrator | `이모지` + `역할` 옵션. 안내 메시지에 `react()` 후 `reaction_roles`에 저장 |

**이벤트**

| 이벤트 | 동작 |
|--------|------|
| `messageReactionAdd` | DB 매칭 시 역할 **지급** (partial reaction fetch 지원) |
| `messageReactionRemove` | DB 매칭 시 역할 **회수** |
| `guildMemberAdd` | `DEFAULT_ROLE_NAME` 역할 자동 부여 |

**이모지 파싱:** `<:name:id>` 형식이면 `name`만 DB에 저장. 조회 시 `emoji.name` 또는 `emoji.id`로 매칭.

---

### 2. 활동 통계 — `function/activity.js`

**목적:** 메시지·음성 시간 추적, TOP 10 랭킹, 개인 통계, 72시간 비활성 유저 목록.

| 슬래시 명령 | 권한 | 동작 |
|-------------|------|------|
| `/stats` | 전체 | 본인 또는 `user` 옵션 대상의 통계 임베드 (ephemeral) |
| `/rank` | 전체 | TOP 10 임베드 + 새로고침 버튼. 이전 `/rank` 메시지 삭제 |
| `/비활성유저확인` | Administrator | 72시간 미활동 유저 목록 (최대 20명 표시) + 새로고침 버튼 |

**버튼 `customId`**

| ID | 동작 |
|----|------|
| `leaderboard_refresh` | 랭킹 임베드 갱신 |
| `inactive_refresh` | 비활성 목록 갱신 (유저당 30초 쿨다운) |

**이벤트**

| 이벤트 | 동작 |
|--------|------|
| `messageCreate` | 봇 제외, `messages++`, `lastActivity` 갱신 |
| `voiceStateUpdate` | 입장: `voiceJoinTimes` 기록 / 퇴장: `voiceTime` 누적, `sendOrUpdateLeaderboard` |

**비활성 판정:** `lastActivity < now - 72h` 또는 DB 기록 없음. **`AFK_ROLE_NAME` 역할 보유 시 목록에서 제외.**

**리더보드 자동 갱신:** 음성 채널 퇴장 시 `CHANNEL_ACTIVITY` 채널의 고정 메시지(`leaderboardMessageId`) edit.

---

### 3. 연령 인증 — `function/age.js`

**목적:** 성인/미성년 역할을 버튼으로 1회 선택 (역할 삭제 후 재선택 가능).

| 슬래시 명령 | 권한 | 동작 |
|-------------|------|------|
| `/연령설정` | Administrator | `CHANNEL_AGE`에 버튼 임베드 생성/수정 |

**버튼**

| customId | 역할 |
|----------|------|
| `age_adult` | `ROLE_ADULT` 부여, DB `ADULT` |
| `age_minor` | `ROLE_MINOR` 부여, DB `MINOR` |

**로직:** DB에 기록이 있고 **실제로** 성인/미성년 역할을 아직 가지고 있으면 변경 차단. 역할이 삭제됐으면 재선택 허용.

**부팅 시:** `client.once('ready')`에서 `client.guilds.cache.first()` 기준으로 연령 메시지 자동 갱신.

---

### 4. 잠수 (AFK) — `function/afk.js`

**목적:** 기간 한정 잠수 역할, 활동 통계 비활성 목록에서 제외.

| 슬래시 명령 | 동작 |
|-------------|------|
| `/잠수` | `사유`, `일수` → DB 저장 + `AFK_ROLE_NAME` 역할 부여 |
| `/잠수목록` | 전체 잠수 유저 임베드 |
| `/잠수해제` | 본인 해제 또는 관리자가 `유저` 지정 해제 |

**백그라운드:** 30분마다 `expiry <= now` 유저 역할 제거 및 DB 삭제.

**서버 요구사항:** 이름이 `AFK_ROLE_NAME`(기본 `잠수`)인 역할이 서버에 존재해야 함.

---

### 5. 제작자 전용 전송 — `function/say.js`

| 슬래시 명령 | 동작 |
|-------------|------|
| `/전송` | `채널` + `내용` → 해당 텍스트 채널에 `send()` |

- 슬래시 목록에는 Administrator로 보이지만, 실행 시 **`interaction.user.id === BOT_OWNER_ID`** 만 허용.
- 그 외 유저: ephemeral 거부 메시지.

---

### 6. 마인크래프트 서버 제어 — `function/minecraftSV.js`

**목적:** Windows 호스트에서 로컬 마크 서버 프로세스 제어 (Discord 버튼 UI).

| 슬래시 명령 | 동작 |
|-------------|------|
| `/마크서버` | 제어 패널 임베드 + 3개 버튼 |

| 버튼 customId | 동작 |
|---------------|------|
| `mc_on` | `on.bat` 실행 (`MINECRAFT_SERVER_PATH` env 전달). 10초마다 TCP `MC_HOST:MC_PORT` 연결 시도, 최대 30회 후 완료/타임아웃 알림 |
| `mc_off` | `off.bat` 실행 → 10초 후 포트 닫힘 확인 → 성공 시 패널 메시지 삭제 |
| `mc_status` | 포트 열림/닫힘 채널 공지 |

**플랫폼:** Windows + 로컬 MC 서버 전제. Linux/Mac에서는 bat/spawn 방식 수정 필요.

---

## 슬래시 명령어 전체 목록

| 명령 | 모듈 | 관리자 전용 | 비고 |
|------|------|:-----------:|------|
| `/역할메시지생성` | role | ✅ | |
| `/역할연결` | role | ✅ | |
| `/stats` | activity | | 옵션: `user` |
| `/rank` | activity | | 버튼: 새로고침 |
| `/비활성유저확인` | activity | ✅ | 72시간 기준 |
| `/연령설정` | age | ✅ | |
| `/잠수` | afk | | |
| `/잠수목록` | afk | | |
| `/잠수해제` | afk | | 타인 해제는 관리자 |
| `/전송` | say | | 실제 실행은 BOT_OWNER만 |
| `/마크서버` | minecraftSV | | 버튼 UI |

명령 등록 위치: `index.js` → `client.once('ready')` → Discord REST `applicationGuildCommands` (단일 길드).

---

## Discord Gateway 설정

### Intents (`index.js`)

- `Guilds`, `GuildMembers`, `GuildMessages`, `GuildVoiceStates`
- `MessageContent`, `GuildMessageReactions`

Developer Portal에서 **Privileged Intent**(Members, Message Content) 활성화 필요할 수 있음.

### Partials

- `Message`, `Reaction`, `User`, `Channel`  
→ 봇 재시작 전 메시지의 반응 역할 처리용.

---

## 마인크래프트 서버 연동

```
Discord 버튼 (mc_on)
    → spawn cmd /c start on.bat
        → cd %MINECRAFT_SERVER_PATH%  (Node가 .env 값을 env로 주입)
        → call run.bat

Discord 버튼 (mc_off)
    → exec off.bat
        → netstat :25565 LISTENING → taskkill /f /pid
```

상태 확인은 **게임 프로토콜이 아닌 TCP 포트 연결**만 사용 (`net.Socket`).

---

## 설치 및 실행

```bash
# 1. 의존성
npm install

# 2. 환경 설정
cp .env.example .env   # Windows: copy .env.example .env
# .env 값 편집

# 3. 실행
npm start
```

**사전 준비 (Discord)**

1. [Discord Developer Portal](https://discord.com/developers/applications)에서 봇 생성
2. 봇을 대상 서버에 초대 (필요 권한: 메시지 관리, 역할 관리, 반응 추가, 음성 상태 읽기 등)
3. 봇 역할 순위를 지급할 역할들보다 **위**에 배치

**Git에 올리지 않는 것:** `.env`, `*.db`, `node_modules/` (`.gitignore` 참고)

---

## 확장 / 수정 시 참고

### 새 슬래시 명령 추가

1. 기능이 독립적이면 `function/newFeature.js`에 `getNewCommands` + `setupNewSystem` 작성
2. `index.js`에서 `require`, `setupNewSystem(...)`, `commands` 배열에 spread
3. `customId`·`commandName`이 기존과 겹치지 않는지 확인

### 새 환경 변수 추가

1. `.env.example`에 키 추가
2. `config/env.js`에 필드 추가 (`required()` 또는 기본값)
3. 해당 모듈에 `config` 전달

### 단일 서버 제한

`DISCORD_GUILD_ID` 하나만 사용합니다. 멀티 길드 지원 시 `guildId` 하드코딩·`guilds.cache.first()` 사용처(`age.js`)를 전부 수정해야 합니다.

### 제거된 / 미구현 기능

- `/청소` (메시지 일괄 삭제): 과거 등록만 있었고 핸들러 없음 → **현재 코드베이스에 없음**

---

## 의존 모듈 요약

```json
{
  "discord.js": "^14.25.1",
  "better-sqlite3": "^12.6.2",
  "dotenv": "^17.x"
}
```

---

## 라이선스

ISC (`package.json` 기준)
