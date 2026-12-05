// Indexed by the stable choice UUID suffixes from db/seed_exhibition.sql.
type Cue = readonly [prop: string, motion: string, caption: string];

const cues: Record<number, readonly Cue[]> = {
  1: [
    ["litter", "collect", "바닥의 쓰레기를 집어 들어 쓰레기통에 넣습니다."],
    ["litter", "pass", "바닥의 쓰레기를 그대로 두고 지나갑니다."],
    ["litter", "drop", "쓰레기 옆에 종이 뭉치가 하나 더 떨어집니다."],
  ],
  2: [
    ["signal", "wait", "보행 신호가 빨간불에서 초록불로 바뀝니다."],
    ["signal", "check", "좌우를 살핀 뒤 건너기 시작합니다."],
    ["signal", "rush", "빨간불이 켜진 채로 발걸음을 재촉합니다."],
  ],
  3: [
    ["wallet", "give", "주운 지갑을 주인에게 건넵니다."],
    ["wallet", "collect", "분실물 센터에 맡길 지갑을 챙깁니다."],
    ["wallet", "take", "지갑에서 지폐를 꺼내고 지갑은 돌려줍니다."],
  ],
  4: [
    ["queue", "warn", "줄을 가리키자 앞에 끼어든 사람이 뒤로 물러납니다."],
    ["queue", "wait", "그 사람이 앞자리에 선 채로 버스를 기다립니다."],
    ["queue", "rush", "대기열 앞으로 빠르게 끼어듭니다."],
  ],
  5: [
    ["marker", "guide", "아이에게 방향을 가리키고 보호자를 찾으러 함께 출발합니다."],
    ["phone", "guide", "아이와 함께 안내를 받을 곳으로 향합니다."],
    ["marker", "pass", "울고 있는 아이를 지나칩니다."],
  ],
  7: [
    ["phone", "call", "휴대폰을 꺼내 불법 주차를 신고합니다."],
    ["car", "pass", "길을 막은 차를 피해 지나갑니다."],
    ["car", "mark", "차 옆면에 낙서 자국이 남습니다."],
  ],
  8: [
    ["money", "give", "받았던 지폐를 직원 쪽으로 돌려줍니다."],
    ["money", "collect", "거스름돈을 주머니에 넣습니다."],
    ["money", "show", "친구가 볼 수 있게 지폐를 들어 보입니다."],
  ],
  9: [
    ["seat", "guide", "빈자리를 가리켜 노약자가 앉도록 자리를 비켜 줍니다."],
    ["seat", "sit", "빈자리에 천천히 앉습니다."],
    ["seat", "rush", "다른 사람이 다가오기 전에 빈자리로 서둘러 갑니다."],
  ],
  10: [
    ["paper", "refuse", "친구가 내민 답안지를 손으로 밀어냅니다."],
    ["paper", "pass", "내민 답안지에서 시선을 돌립니다."],
    ["paper", "collect", "친구가 내민 답안지를 받아 듭니다."],
    ["paper", "show", "선생님 쪽으로 답안지를 들어 보입니다."],
  ],
  11: [
    ["recycle", "collect", "바닥의 재활용품을 집어 분리수거함에 넣습니다."],
    ["phone", "call", "휴대폰으로 관리소에 분리수거장 상태를 알립니다."],
    ["recycle", "drop", "분리수거함 앞에 쓰레기가 하나 더 쌓입니다."],
  ],
  12: [
    ["marker", "guide", "목적지 쪽으로 걸음을 옮깁니다."],
    ["bus", "wait", "다가오는 버스를 기다립니다."],
    ["car", "drive", "승용차가 출발합니다."],
  ],
  13: [
    ["phone", "photo", "꽃밭 바깥에서 휴대폰을 들어 사진을 찍습니다."],
    ["flower", "photo", "꽃밭 안에서 셔터가 터지고 꽃이 흔들립니다."],
    ["flower", "take", "꽃 한 송이를 집어 듭니다."],
  ],
  14: [
    ["litter", "collect", "하천에 쌓인 쓰레기를 집어 올립니다."],
    ["phone", "call", "하천의 쓰레기 문제를 휴대폰으로 접수합니다."],
    ["litter", "pass", "하천의 쓰레기를 그대로 두고 돌아섭니다."],
  ],
  15: [
    ["mug", "use", "손잡이 달린 다회용 컵을 들어 사용합니다."],
    ["cup", "use", "일회용 컵을 들어 사용합니다."],
    ["cups", "collect", "포개진 일회용 컵 여러 개를 한꺼번에 챙깁니다."],
  ],
  16: [
    ["crate", "lift", "이웃과 함께 짐을 들어 올립니다."],
    ["phone", "call", "휴대폰을 꺼내 도움을 요청합니다."],
    ["crate", "pass", "짐을 멘 이웃의 곁을 지나갑니다."],
  ],
  17: [
    ["flag", "lift", "자원봉사에 합류해 축제 깃발을 세웁니다."],
    ["flag", "show", "깃발이 펄럭이는 행사장으로 들어갑니다."],
    ["flag", "take", "행사 장식을 떼어 챙깁니다."],
  ],
  18: [
    ["bowl", "give", "지정된 급식 그릇을 놓자 고양이가 그쪽을 봅니다."],
    ["food", "drop", "길가에 사료가 떨어지고 고양이가 그쪽을 봅니다."],
    ["marker", "refuse", "손을 내젓자 고양이가 몸을 돌립니다."],
  ],
  19: [
    ["litter", "collect", "바닥의 휴지를 주워 치웁니다."],
    ["phone", "call", "관리자에게 화장실 바닥 상태를 알립니다."],
    ["litter", "drop", "바닥에 휴지 하나가 더 떨어집니다."],
  ],
  20: [
    ["tree", "plant", "묘목을 내려놓고 곧게 세웁니다."],
    ["tree", "pass", "심어 놓은 묘목 곁을 지나갑니다."],
    ["tree", "take", "묘목이 흙 밖으로 들려 올라옵니다."],
  ],
  21: [
    ["phone", "call", "휴대폰을 들어 경찰에 신고합니다."],
    ["marker", "warn", "가운데에서 두 사람에게 멈춰 달라는 신호를 보냅니다."],
    ["phone", "photo", "휴대폰을 들어 다투는 사람들을 촬영합니다."],
  ],
  22: [
    ["phone", "refuse", "휴대폰을 내려놓고 이야기를 더 옮기지 않습니다."],
    ["phone", "call", "당사자에게 연락해 들은 이야기를 전합니다."],
    ["marker", "show", "다른 친구 쪽으로 몸을 기울여 귓속말합니다."],
  ],
  23: [
    ["plate", "show", "직원이 볼 수 있도록 잘못 나온 접시를 가리킵니다."],
    ["plate", "wait", "접시를 앞에 둔 채 직원을 기다립니다."],
    ["plate", "use", "음식을 집어 먹기 시작합니다."],
  ],
  24: [
    ["arrow", "guide", "울타리를 따라 돌아가는 방향으로 몸을 돌립니다."],
    ["arrow", "rush", "풀밭을 가로지르는 방향으로 서둘러 향합니다."],
    ["barrier", "hop", "울타리 앞으로 다가가 뛰어넘습니다."],
  ],
  25: [
    ["marker", "warn", "직원을 불러 가게 안쪽을 가리킵니다."],
    ["parcel", "pass", "진열대를 바라보다가 고개를 돌립니다."],
    ["parcel", "take", "진열대 물건을 들어 챙깁니다."],
  ],
  26: [
    ["lamp", "wait", "꺼진 조명 아래에서 안내를 기다립니다."],
    ["lamp", "show", "휴대폰 불빛을 들어 주변을 비춥니다."],
    ["parcel", "take", "어두운 매장에서 물건을 챙깁니다."],
  ],
  27: [
    ["phone", "call", "침수된 도로를 휴대폰으로 신고합니다."],
    ["marker", "warn", "물가를 가리키며 주변 사람에게 다가오지 말라고 알립니다."],
    ["water", "step", "물에 발을 디디자 수면에 파문이 퍼집니다."],
  ],
  28: [
    ["arrow", "guide", "우회 방향을 따라 몸을 돌립니다."],
    ["barrier", "wait", "바리케이드 앞에서 통행이 열리기를 기다립니다."],
    ["barrier", "slide", "바리케이드가 옆으로 밀립니다."],
  ],
  29: [
    ["arrow", "guide", "출구 방향으로 몸을 돌려 대피합니다."],
    ["marker", "warn", "주변에 대피하라고 손짓합니다."],
    ["marker", "pass", "경보가 울리는 쪽에서 고개를 돌립니다."],
  ],
  30: [
    ["phone", "call", "휴대폰을 꺼내 광장의 수상한 상자를 신고합니다."],
    ["marker", "warn", "상자 앞에서 손을 들어 접근을 막습니다."],
    ["mystery", "open", "상자 뚜껑이 열리고 안쪽의 빛이 새어 나옵니다."],
  ],
};

export function v003ChoiceReaction(code?: string, choiceId?: string) {
  const situation = /^EXHIBITION_(\d{2})$/.exec(code ?? "");
  const choice = /^40000000-0000-0000-0000-000000000(\d{2})([1-4])$/.exec(choiceId ?? "");
  if (!situation || !choice || situation[1] !== choice[1]) return;
  const cue = cues[Number(situation[1])]?.[Number(choice[2]) - 1];
  if (!cue) return;
  const [prop, motion, caption] = cue;
  return { prop, motion, caption };
}
