# 对弈程序协议 v0.5

网页、内置对手和命令行裁判使用同一套 [引擎](src/engine.ts)。外部程序由 [arena.mjs](tools/arena.mjs) 启动。示例 [bot.py](examples/bot.py) 可与另一份程序或内置对手对弈。

## 核心与经济

唯一取胜方式是摧毁敌方核心。双方在齐射中同毁或第 60 轮结束时双方核心均存活，均判和。核心初始耐久 10，格上有驻军时由驻军承受本轮全部火力。双方都没有部队时仍可积攒能量部署援军。

开局 5 能量，轮末基础收入 1，A/B/C 和两座能源站各提供 1，库存上限 12。轮末由有补给的驻军控制站点，相邻有敌军时中立。工程车建前哨花费 2，前哨最多 6 座，含初始两座。每轮最多部署一支，最多 14 支。新兵和新前哨下轮起可以下令。补给从核心沿相距至多 4 格的己方建筑传递，联网建筑为 3 格内己方单位供给。两种连接都需要至少一条中间格无敌方单位和建筑的最短路。断供攻击力 −1，最低伤害 1，连续第二轮起每轮损失 1 耐久，最低保留 1 点。断供不能控制站点，受击仍会阵亡。恢复补给后断供计数清零，不自动回血。

## 启动比赛

从项目根目录运行以下命令。

```powershell
node tools/arena.mjs --a examples/python.json --b expert --seed 1729 --timeout 5000 --memory 512 --out match-001.json
node tools/arena.mjs --verify match-001.json
```

| 参数 | 约定 |
| --- | --- |
| `--a` / `--b` | 极光 0 / 暗影 1。取 `standard`、`expert` 或本地程序配置文件路径。默认标准对竞赛 |
| `--seed` | 0 到 999999999，默认 1729 |
| `--timeout` | 外部程序每次回复的时限，默认 5000 毫秒，包含首次启动 |
| `--memory` | 默认不启用。正整数指定可选内存限制，单位 MiB。Windows 需要 `python`，其他支持的平台需要 `python3` |
| `--out` | 写入一个新文件，包含目标、计划、阶段校验值和结局。未指定则仅输出比赛结果 |
| `--verify` | 在本机重新演算该文件并校验每个阶段和结局 |
| `--quiet` | 省略逐轮核心耐久和能量输出 |

程序配置文件为 JSON 字符串数组。首项是程序，后续各项是参数。裁判不经过 shell，工作目录继承启动目录。两个外部席位各使用一个独立常驻进程。

```json
["python", "-u", "examples/bot.py"]
```

标准输入与输出均为 UTF-8。**每次接收一行 JSON，只向 stdout 回送一行 JSON，并立即刷新。** 日志写到 stderr。每行回复最多 65536 个字符，避免预先输出下一轮回复。裁判仅在两方均锁定之后推进。比赛结束后裁判关闭子进程。请只使用可信的本地程序。

## 1. 独立选卡

首条消息的 `type` 是 `objective`，包含 `rulesVersion`、`rules`、`player`、`seed`、`candidates`、`terrain`、`sites`、`units`、`bases` 和 `stats`。初始布局公开。两方的选卡结果独立保管。返回以下任意一个值。

```json
{"objective":"wings"}
```

```json
{"objective":"pressure"}
```

`wings` 需要控制两座外站，`pressure` 需要控制中央站且对方至少一个初始前哨已毁或离线。第一次达成触发公开预警，连续第二轮达成一次性加 2 能量。

## 2. 每轮观察

请求中 `type` 为 `plan`。以下节选只展示与示例有关的字段。

```json
{
  "rulesVersion": "0.5", "type": "plan", "player": 0, "seed": 1729, "round": 1,
  "attempt": 0, "error": null,
  "observation": {
    "side": 0,
    "resources": {"energy": 5, "slots": 6},
    "ownSecretObjective": "wings",
    "ownUnits": [{"id":"u00","side":0,"class":"scout","at":[3,2],"hp":2,"supplied":true,"cut":0}],
    "visibleEnemies": [],
    "contacts": [],
    "lastSeen": [],
    "events": []
  },
  "costs": {"basic":1,"deploy":1,"conditional":2},
  "legalOrderTemplates": [{"unitId":"u00","actions":[{"type":"march","path":[[4,2],[5,2]]}]}]
}
```

- `terrain` 按 `11*r + q` 索引，坐标为 `[q,r]`。地形值为 `plain`、`forest`、`hill`、`water`、`ruin`。六向邻格偏移为 (1,0)、(0,1)、(-1,1)、(-1,0)、(0,-1)、(1,-1)。
- `bases` 列出公开建筑、所属方、联网状态、位置、耐久和是否初始建筑。`sites` 前三项是北站 A、中央站 B、南站 C，后两项是能源站。`owner` 为 0、1 或 null。
- 顶层 `rules` 提供回合上限、设施耐久、收入和容量等规则常量。`costs` 是命令位费用，`deploymentCosts` 给出各兵种的能量费用。双方核心耐久从 `observation.bases` 的 `kind: "core"` 读取，已毁核心会被移除。
- `players` 含双方能量和任务状态，敌方 `objective` 只在触发预警后出现。`visibleCells` 是已看清格子的坐标数组。`visibleEnemies` 只含当前看见的敌军。`lastSeen` 保留未被新观察排除的最后目击，含当前目击及带轮次的较旧记录，不能视为当前占位。
- `contacts` 仅列出本方对敌军的有效标记。每项包含 `id`、`source` 和 `until`，可按 `id` 查找 `visibleEnemies` 中的实时位置、兵种和耐久。来源 `scan` 表示侦察追踪，`fire` 表示开火暴露。两种来源可同时存在，截止轮包含在有效期内，剩余轮数为 `until - round + 1`。标记随人移动，穿透林地，不照亮邻格。阵亡或过期时清除。
- `events` 是刚结束一轮的本方可读事件。每条含 `round`、`phase`、`side`、`kind`、`text`。足迹另有 `zone`、`step`、`dir`。程序可在进程内自行保留历史。对手计划和同一轮尚未结算的信息不会发给程序。
- `tracked` 和 `reveal` 事件只发给观察方，`side` 为被追踪或暴露者所属方，`at` 为事件发生时的目标位置。双方可见的 `signal` 只给出侦察信号与区域。公开 `shot` 给出射手所在区及落点。核心受损的 `damage` 事件可带 `bonus`，表示本轮已计入总伤害的偷袭加成之和。盲射不回报未看见的部队伤害。
- `legalOrderTemplates` 给出各单位静态可选动作。还需检查命令位、费用、重复目标和整份计划的限制。它不会过滤因隐藏占位而受阻的走法。部署和条件命令按下面的结构组合，不枚举所有组合。

## 3. 提交计划

同一单位每轮最多一令，未下令即待机。提交 `{"plan":[]}` 可全军待机。普通命令和部署各占 1 位，条件占 2 位。下面是一份适用于种子 1729 的极光首轮计划，使用 4 位并预留 5 能量。

```json
{
  "plan": [
    {"unitId":"u01","type":"march","path":[[3,6]]},
    {
      "unitId":"u00","type":"conditional",
      "if":{"type":"confirmedEmptyAt","at":[5,2]},
      "then":{"type":"march","path":[[4,2],[5,2]]},
      "else":{"type":"wait"}
    },
    {"type":"deploy","baseId":"c0","class":"scout"}
  ]
}
```

| 类型 | 参数 | 能量 |
| --- | --- | ---: |
| `march` | `path` 包含 1 或 2 个连续邻格，不能超过兵种步数 | 0 |
| `attack` | `at` 为射程内的非自身格 | 0 |
| `scan` | `at` 为距离 ≤3 的目标单格，仅限斥候的普通命令 | 0 |
| `repair` | `target` 为相邻己方实体 ID，仅限工程车 | 1 |
| `build` | `at` 为相邻无设施平原，仅限工程车 | 2 |
| `wait` | 无参数，显式普通待机占 1 位，省略整条命令则不占位 | 0 |
| `deploy` | 无 `unitId`。`baseId` 为己方联网建筑 ID，`class` 为 `scout`、`guard`、`rider` 或 `engineer` | 5 / 7 / 8 / 6 |

**侦察**　例如 `{"unitId":"u00","type":"scan","at":[5,2]}` 占用 1 个命令位和斥候本轮行动。库存为 0 也可使用，多名斥候各自下令。目标格整轮可见，停留或途经的敌军从本轮起追踪 3 轮。包含普通与条件行军的每一步以及后勤部署。复扫刷新，空格不跨轮保留。对应常量为 `rules.scanRange = 3`、`scanCost = 0`、`scanRounds = 3`。

**偷袭**　核心没有视野，前哨视野 1。双方行军全部结束后、齐射前以各自视野逐个判定射手。守方看不到射手时，该发为偷袭。基础伤害为 `max(1, 攻击力 − 轮初断供减攻 − 废墟减伤)`。偷袭直击核心额外 +1，驻军挡下整轮齐射时无加成、无溢出。隐蔽开火即使射空也暴露到下一轮末。可见时开火不续期。对应常量为 `rules.coreSight = 0`、`ambushBonus = 1`、`revealRounds = 2`。断供损耗下限为 `rules.cutHpFloor = 1`。

条件使用 `if.type` 与 `if.at`。可选 `enemyVisibleAt`、`confirmedEmptyAt`、`enemyVisibleNear`。判断分别对应该格看见敌军、该格看清且无单位、该格或邻格看见敌军。只判断一次。`then` 与 `else` 不带 `unitId`，只能是本单位可执行的行军、攻击、修复、建造或待机。省略 `else` 等价于待机。预留两者中较高的能量，行动成功才实际扣费。

裁判严格执行提交的 `path`。每步开始时已有单位占据的格子不能进入，抢同一空格的单位全部停步，受阻后不再执行剩余步骤。若有两条等长路线，请在提交前检查己方途经格和终点。普通行军结束后才开始条件判定和条件行军。使用 Node.js 的程序可选用 [planRoutes](src/routes.ts) 在提交前检查计划。调用 `planRoutes(observation, plan.map(order => ({ order })))` 会返回调整后的 `orders` 和冲突提示 `risks`。设 `manual: true` 可固定普通行军或成立分支的路径，`manualElse: true` 固定否则分支。

## 4. 纠错与验证

整份计划被拒绝时，裁判向该方重发相同观察，`attempt` 从 0 增加，`error` 给出错误码，例如 `SLOT_LIMIT`、`ENERGY_LIMIT`、`DUPLICATE_UNIT`、`INVALID_BRANCH`、`POST_LIMIT` 或 `INVALID_DEPLOY`。每轮至多提交三次。超时、协议错误或三次非法计划终止该场并返回非零状态。非法提交不消耗命令位或广播信号。

内存限制器在 Windows 对启动器及其子进程应用作业对象总内存上限，在支持 `RLIMIT_AS` 的系统上设置进程虚拟地址空间限制。大地址空间运行时需按需提高限制。该限制不提供文件系统或网络隔离。

回放和规则版本须一致。v0.5 的结果包含 `winner` 和 `reason`，胜者为 0 或 1，平局为 null。核心摧毁（含同毁）对应 `core`，回合上限对应 `limit`。命令行还输出 `coreHp` 和 `energy` 数组，按极光、暗影排列。回放文件包含版本、种子、双方目标与分轮计划，另附 32 位确定性状态校验值。可在浏览器「新对局 → 载入回放」中选择 [示例](../examples/first-match.json) 查看。校验用于发现演算差异，不用于证明文件来源。
