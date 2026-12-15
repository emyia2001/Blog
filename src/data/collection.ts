/**
 * 「拾集」收藏数据。
 *
 * - 非音乐分类在 collection.json 中维护（Obsidian 插件「拾集管理」直接编辑该文件）。
 * - 「音乐」的数据由 `npm run sync:music` 从网易云公开歌单生成
 *   （见 `src/data/music.generated.ts`，勿手改）；这里按 id=music 注入分类。
 */
import collectionJson from "./collection.json";
import { MUSIC_ALBUMS } from "./music.generated";

export interface CollectionItem {
  title: string;
  creator: string;
  year: number;
  hue: number;
  note: string;
  /** 封面图（音乐为网易云封面，其余可放 img.snarkm.com 或外链） */
  cover?: string;
  /** 外链：点击卡片跳转（音乐 → 网易云专辑播放页） */
  link?: string;
  /** 详情弹层里的内容简介（比 note 更长，可留空） */
  desc?: string;
  /** 评分（10 分制）与评价人数；ratingSource 标注来源，如「豆瓣」「Bangumi」 */
  rating?: number;
  ratingCount?: number;
  ratingSource?: string;
  /** 出版/上映信息（出版社或制片国家 / 年月或上映日 / 页数或片长、集数） */
  press?: string;
  pubdate?: string;
  pages?: string;
  /** 简介来源（维基百科条目 URL，用于署名） */
  descSource?: string;
  /** 网易云专辑 ID（音乐分类，由同步脚本写入） */
  albumId?: number;
  /** 这张专辑在歌单里的全部曲目（音乐分类，弹窗里列出） */
  tracks?: { id: number; name: string }[];
}

export interface CollectionCategory {
  id: string;
  label: string;
  en: string;
  items: CollectionItem[];
}

const collectionData = collectionJson as unknown as CollectionCategory[];

export const COLLECTION: CollectionCategory[] = collectionData.map((cat) =>
  cat.id === "music"
    ? {
        ...cat,
        // 音乐由网易云歌单同步生成，不写进 collection.json
        items: MUSIC_ALBUMS.map((album) => ({
          title: album.title,
          creator: album.creator,
          year: album.year,
          hue: 0,
          note: "",
          cover: album.cover,
          link: album.link,
          albumId: album.albumId,
          tracks: album.tracks.map((t) => ({ id: t.songId, name: t.songName })),
        })),
      }
    : cat,
);

export const COLLECTION_TOTAL = COLLECTION.reduce((sum, cat) => sum + cat.items.length, 0);
