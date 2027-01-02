/**
 * Inventory item catalog.
 *
 * Single source of truth for frontend item metadata: selectable items, English
 * display names, icon files, backend id map (must mirror `ITEM_MAP` in
 * `src-tauri/src/save_shared.rs`) and pinyin search keys.
 * `src/data/__tests__/items.test.ts` guards parity with the Rust table,
 * bundled icons and translations.
 */

export interface InventoryItem {
  id: string;
  image: string;
}

/** 物品英文名 → id（与后端 ITEM_MAP 一一对应） */
export const ITEM_ID_BY_NAME: Record<string, number> = {
  AlmondConcentrate: 1,
  BugSpray: 2,
  Camera: 3,
  AlmondWater: 4,
  Chainsaw: 5,
  DivingHelmet: 6,
  EnergyBar: 7,
  Firework: 8,
  Flaregun: 9,
  Flashlight: 10,
  GlowstickBlue: 11,
  GlowStick: 12,
  GlowstickRed: 13,
  GlowstickYellow: 14,
  Juice: 15,
  LiquidPain: 16,
  Rope: 17,
  LiDAR: 18,
  Thermometer: 19,
  Ticket: 20,
  WalkieTalkie: 21,
  MothJelly: 22,
  Crowbar: 23,
  Knife: 24,
  Toy: 25,
  SnowBall: 26,
  Crampon: 27,
  VestLight: 28,
  BirdSeed: 29,
  AudioFrequencyDevice: 30,
  FirePit_Page_Barn: 31,
  FirePit_Page_Farm: 32,
  FirePit_Page_FirePlace: 33,
  FirePit_Page_Forest: 34,
  FirePit_Page_GasStation: 35,
  FirePit_Page_Lightfield: 36,
  FirePit_Page_Maze: 37,
};

export const AVAILABLE_ITEMS: InventoryItem[] = [
  { id: "AlmondConcentrate", image: "AlmondConcentrate.png" },
  { id: "BugSpray", image: "BugSpray.png" },
  { id: "Camera", image: "Camera.png" },
  { id: "AlmondWater", image: "AlmondWater.png" },
  { id: "Chainsaw", image: "Chainsaw.png" },
  { id: "Crowbar", image: "Crowbar.png" },
  { id: "DivingHelmet", image: "DivingHelmet.png" },
  { id: "EnergyBar", image: "EnergyBar.png" },
  { id: "Firework", image: "Firework.png" },
  { id: "Flaregun", image: "Flaregun.png" },
  { id: "Flashlight", image: "Flashlight.png" },
  { id: "GlowstickBlue", image: "GlowstickBlue.png" },
  { id: "GlowStick", image: "GlowStick.png" },
  { id: "GlowstickRed", image: "GlowstickRed.png" },
  { id: "GlowstickYellow", image: "GlowstickYellow.png" },
  { id: "Knife", image: "Knife.png" },
  { id: "LiquidPain", image: "LiquidPain.png" },
  { id: "Juice", image: "Juice.png" },
  { id: "Rope", image: "Rope.png" },
  { id: "LiDAR", image: "LiDAR.png" },
  { id: "Thermometer", image: "Thermometer.png" },
  { id: "Ticket", image: "Ticket.png" },
  { id: "Toy", image: "Teddy_Bear.png" },
  { id: "WalkieTalkie", image: "WalkieTalkie.png" },
  { id: "MothJelly", image: "MothJelly.png" },
  { id: "SnowBall", image: "SnowBall.png" },
  { id: "Crampon", image: "Crampon.png" },
  { id: "VestLight", image: "VestLight.png" },
  { id: "BirdSeed", image: "BirdSeed.png" },
  { id: "AudioFrequencyDevice", image: "Thermometer.png" },
  { id: "FirePit_Page_Barn", image: "SnowAngel.png" },
  { id: "FirePit_Page_Farm", image: "SnowAngel.png" },
  { id: "FirePit_Page_FirePlace", image: "SnowAngel.png" },
  { id: "FirePit_Page_Forest", image: "SnowAngel.png" },
  { id: "FirePit_Page_GasStation", image: "SnowAngel.png" },
  { id: "FirePit_Page_Lightfield", image: "SnowAngel.png" },
  { id: "FirePit_Page_Maze", image: "SnowAngel.png" },
];

/** English display names (fuzzy search fallback / en-US parity). */
export const ITEM_ENGLISH_NAMES: Record<string, string> = {
  AlmondConcentrate: "Almond Concentrate",
  BugSpray: "Bug Spray",
  Camera: "Camera",
  AlmondWater: "Almond Water",
  Chainsaw: "Chainsaw",
  Crowbar: "Crowbar",
  DivingHelmet: "Diving Helmet",
  EnergyBar: "Energy Bar",
  Firework: "Firework",
  Flaregun: "Flare Gun",
  Flashlight: "Flashlight",
  GlowstickBlue: "Blue Glow Stick",
  GlowStick: "Green Glow Stick",
  GlowstickRed: "Red Glow Stick",
  GlowstickYellow: "Yellow Glow Stick",
  Knife: "Knife",
  LiquidPain: "Liquid Sorrow",
  Juice: "Juice",
  Rope: "Rope",
  LiDAR: "Scanner",
  Thermometer: "Thermometer",
  Ticket: "Ticket",
  Toy: "Teddy Bear",
  WalkieTalkie: "Walkie Talkie",
  MothJelly: "Moth Jelly",
  SnowBall: "Snow Ball",
  Crampon: "Crampon",
  VestLight: "Vest Light",
  BirdSeed: "Small Bird Feed",
  AudioFrequencyDevice: "Audio Frequency Device",
  FirePit_Page_Barn: "Plushie (Barn)",
  FirePit_Page_Farm: "Plushie (Farm)",
  FirePit_Page_FirePlace: "Plushie (Fireplace)",
  FirePit_Page_Forest: "Plushie (Forest)",
  FirePit_Page_GasStation: "Plushie (Gas Station)",
  FirePit_Page_Lightfield: "Plushie (Lightfield)",
  FirePit_Page_Maze: "Plushie (Maze)",
};

/** Map an inventory item id to its icon file under /icons/ETB_UI/. */
export const getItemImageFile = (itemName: string | null | undefined): string | null => {
  if (!itemName || itemName === "None") return null;
  if (itemName === "Toy") return "Teddy_Bear.png";
  if (itemName === "AudioFrequencyDevice") return "Thermometer.png";
  if (itemName.startsWith("FirePit_Page_")) return "SnowAngel.png";
  return `${itemName}.png`;
};

/**
 * 物品中文名的拼音映射 —— 轻量、零依赖（模糊搜索支持拼音输入，如 "xingrenshui" → 杏仁水）
 * 格式：[全拼, 首字母缩写?]；全拼不带声调，ü 用 lv 表示。
 */
const PINYIN_MAP: Record<string, [full: string, initials?: string]> = {
  AlmondConcentrate: ["xingrennongsuoye", "xrnsy"],
  BugSpray: ["shachongji", "scj"],
  Camera: ["xiangji", "xj"],
  AlmondWater: ["xingrenshui", "xrs"],
  Chainsaw: ["dianju", "dj"],
  Crowbar: ["qiaogun", "qg"],
  DivingHelmet: ["qianshuitoukui", "qstk"],
  EnergyBar: ["nengliangbang", "nlb"],
  Firework: ["yanhua", "yh"],
  Flaregun: ["xinhaoqiang", "xhq"],
  Flashlight: ["shoudiantong", "sdt"],
  GlowstickBlue: ["lanseyingguangbang", "lsygb"],
  GlowStick: ["lvseyingguangbang", "lsygb"],
  GlowstickRed: ["hongseyingguangbang", "hsygb"],
  GlowstickYellow: ["huangseyingguangbang", "hsygb"],
  Knife: ["daoju", "dj"],
  LiquidPain: ["yetitongku", "yttk"],
  Juice: ["guozhi", "gz"],
  Rope: ["shengsuo", "ss"],
  LiDAR: ["saomiaoyi", "smy"],
  Thermometer: ["wenduji", "wdj"],
  Ticket: ["piao", "p"],
  Toy: ["taidixiong", "tdx"],
  WalkieTalkie: ["duijiangji", "djj"],
  MothJelly: ["feieguodong", "fegd"],
  SnowBall: ["xueqiu", "xq"],
  Crampon: ["bingzhua", "bz"],
  VestLight: ["beixindeng", "bxd"],
  BirdSeed: ["xiaoxingniaoleisiliao", "xxnlsl"],
  AudioFrequencyDevice: ["shengpinyi", "spy"],
  FirePit_Page_Barn: ["maorongwanjugucang", "mrwjgc"],
  FirePit_Page_Farm: ["maorongwanjunongchang", "mrwjnc"],
  FirePit_Page_FirePlace: ["maorongwanjubilu", "mrwjbl"],
  FirePit_Page_Forest: ["maorongwanjusenlin", "mrwjsl"],
  FirePit_Page_GasStation: ["maorongwanjijiayouzhan", "mrwjjyz"],
  FirePit_Page_Lightfield: ["maorongwanjudengchang", "mrwjdc"],
  FirePit_Page_Maze: ["maorongwanjumigong", "mrwjmg"],
};

/** 返回物品 ID 对应的拼音文本列表（全拼、首字母缩写） */
export function getPinyinTexts(itemId: string): string[] {
  const entry = PINYIN_MAP[itemId];
  if (!entry) return [];
  return entry[1] ? [entry[0], entry[1]] : [entry[0]];
}
