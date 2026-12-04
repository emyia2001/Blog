import { get } from "node:https";
import { STEAM_ID } from "../consts";
import fallbackData from "../data/steam-fallback.json";

// Steam 游戏库取数（构建期执行，烤进 /games/）。
// 一次 GetOwnedGames 取齐完整库：每款游戏的 appid / 名称 / 总时长 /
// 近两周时长（近两周玩过才有该字段）。页面自行按「最近在玩 / 常玩 / 全部」
// 筛选与排序，这里只负责拿全量数据。
//
// 前置条件：个人资料「游戏详情」公开；构建环境配置 STEAM_API_KEY
// （import.meta.env.STEAM_API_KEY ?? process.env.STEAM_API_KEY，与热力图同款）。
// 未配置 / 私密 / 接口失败都返回 null，页面显示空状态，绝不让构建失败。
//
// 封面走 Steam CDN（cdn.cloudflare.steamstatic.com），国内实测可达；
// 个别没有 header 图的条目由页面的 error 监听降级为空白纸底。

const API = "https://api.steampowered.com";
const REQUEST_TIMEOUT_MS = 8_000;
const COVER_BASE = "https://cdn.cloudflare.steamstatic.com/steam/apps";

export interface SteamGame {
  appid: number;
  name: string;
  cover: string;
  /** 近两周游玩分钟数（没玩过为 0） */
  playtime2Weeks: number;
  /** 总游玩分钟数（没玩过为 0） */
  playtimeForever: number;
}

export interface SteamLibrary {
  /** 完整库，按总时长降序（没玩过的排最后，同时长按名称） */
  games: SteamGame[];
  /** Steam 返回的库数量 */
  libraryCount: number;
  /** 全库总时长（分钟） */
  totalMinutes: number;
  /** 近两周有记录的游戏数 */
  recentCount: number;
}

interface ApiGame {
  appid?: number;
  name?: string;
  playtime_2weeks?: number;
  playtime_forever?: number;
}

interface ApiResponse {
  response?: {
    games?: ApiGame[];
    game_count?: number;
  };
}

let warnedNoKey = false;

function readApiKey(): string {
  const env = (
    import.meta as ImportMeta & { env?: Record<string, string | undefined> }
  ).env;
  return (env?.STEAM_API_KEY ?? process.env?.STEAM_API_KEY ?? "").trim();
}

// Steam 的 IPv6 线路在本机 / 部分 CI 环境不可达，Node fetch 默认优先 IPv6
// 会一直等到 12s 超时；这里用 node:https 强制 IPv4（curl -4 实测 <1s 返回）。
function getJson<T>(url: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = get(
      url,
      {
        family: 4,
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          accept: "application/json",
          "user-agent": "snark-blog-build",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`Steam API HTTP ${status}`));
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")) as T);
          } catch (err) {
            reject(err);
          }
        });
        res.on("error", reject);
      }
    );
    req.on("timeout", () => req.destroy(new Error("Steam API timeout")));
    req.on("error", reject);
  });
}

/** 纯函数：把 GetOwnedGames 响应整理成完整游戏库；便于单独验证，不做网络请求 */
export function buildLibrary(
  games: ApiGame[],
  gameCount?: number
): SteamLibrary | null {
  const list = games
    .map((game): SteamGame | null => {
      if (typeof game.appid !== "number") return null;
      const name = game.name?.trim();
      if (!name) return null;
      return {
        appid: game.appid,
        name,
        cover: `${COVER_BASE}/${game.appid}/header.jpg`,
        playtime2Weeks: game.playtime_2weeks ?? 0,
        playtimeForever: game.playtime_forever ?? 0,
      };
    })
    .filter((game): game is SteamGame => game !== null)
    .sort(
      (a, b) =>
        b.playtimeForever - a.playtimeForever ||
        a.name.localeCompare(b.name, "zh-CN")
    );

  if (list.length === 0) return null;

  return {
    games: list,
    libraryCount: gameCount ?? games.length,
    totalMinutes: list.reduce((sum, game) => sum + game.playtimeForever, 0),
    recentCount: list.filter((game) => game.playtime2Weeks > 0).length,
  };
}

// 仓库内快照（src/data/steam-fallback.json）：API 超时 / 未配置 key 时的兜底，
// 保证游戏库页在任何构建环境下都有内容。API 成功时优先用实时数据。
function fallbackLibrary(): SteamLibrary | null {
  const library = buildLibrary(
    fallbackData.games,
    fallbackData.game_count
  );
  if (library) {
    console.warn(
      `[steam] 使用本地快照（${fallbackData.updated}，${library.libraryCount} 款）`
    );
  }
  return library;
}

async function fetchUncached(): Promise<SteamLibrary | null> {
  const apiKey = readApiKey();
  if (!apiKey) {
    if (!warnedNoKey) {
      console.warn("[steam] 未配置 STEAM_API_KEY，使用本地快照");
      warnedNoKey = true;
    }
    return fallbackLibrary();
  }

  try {
    const res = await getJson<ApiResponse>(
      `${API}/IPlayerService/GetOwnedGames/v1/` +
        `?key=${encodeURIComponent(apiKey)}&steamid=${STEAM_ID}` +
        "&include_appinfo=1&include_played_free_games=1&language=schinese"
    );
    const library = buildLibrary(
      res.response?.games ?? [],
      res.response?.game_count
    );
    if (library) {
      console.log(
        `[steam] 游戏库 ${library.libraryCount} 款（近两周 ${library.recentCount} 款，共 ${Math.round(
          library.totalMinutes / 60
        )} 小时）`
      );
    } else {
      console.warn(
        "[steam] 接口未返回游戏：检查个人资料「游戏详情」是否公开、API key 是否有效"
      );
      return fallbackLibrary();
    }
    return library;
  } catch (err) {
    console.warn("[steam] 获取失败，使用本地快照:", err);
    return fallbackLibrary();
  }
}

// dev 下每次请求都会重新渲染；成功结果缓存，失败不缓存以便下次重试
let cached: Promise<SteamLibrary | null> | null = null;

export function fetchSteamLibrary(): Promise<SteamLibrary | null> {
  cached ??= fetchUncached().then((library) => {
    if (!library) cached = null;
    return library;
  });
  return cached;
}
