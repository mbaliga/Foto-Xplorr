import { Component } from "preact";
import { clock, fullDate } from "../core/dates";
import { cannotShow, describeLength, have, picture, type Tier } from "../core/media";
import { Icon } from "../ui/icons";
import { isLive, isRaw } from "../core/albums";
import type { Item, Meta } from "../core/types";

export interface TileProps {
  item: Item; index: number; meta: Meta | undefined; taken: number;
  x: number; y: number; w: number; h: number;
  tier: Tier; chosen: boolean; choosing: boolean; fav: boolean; current: boolean; marks: boolean; moving: boolean;
}
interface TileState { url?: string; bad?: boolean }

/** One photo in the grid. Redraws only when something about it changes. */
export class Tile extends Component<TileProps, TileState> {
  private want: AbortController | null = null;
  private clip: { url: string; stop: boolean } | null = null;
  constructor(p: TileProps) { super(p); this.state = { url: have(p.item, p.tier) ?? have(p.item, "small") }; }
  override componentDidMount(): void { this.fetch(); }
  override componentDidUpdate(was: TileProps): void {
    if (was.item !== this.props.item || was.tier !== this.props.tier) { this.want?.abort(); this.setState({ url: have(this.props.item, this.props.tier) ?? have(this.props.item, "small"), bad: false }); this.fetch(); }
    if (was.moving !== this.props.moving) void this.film();
  }
  override componentWillUnmount(): void { this.want?.abort(); if (this.clip) { this.clip.stop = true; URL.revokeObjectURL(this.clip.url); } }
  override shouldComponentUpdate(p: TileProps, s: TileState): boolean {
    if (s.url !== this.state.url || s.bad !== this.state.bad) return true;
    const a = this.props;
    for (const k in p) if (p[k as keyof TileProps] !== a[k as keyof TileProps]) return true;
    return false;
  }
  private fetch(): void {
    const { item, tier } = this.props;
    if (cannotShow(item)) { this.setState({ bad: true }); return; }
    const c = (this.want = new AbortController());
    const show = (url: string) => { if (!c.signal.aborted) this.setState({ url, bad: false }); };
    const small = picture(item, "small", 0, c.signal);
    small.then((u) => { show(u); if (tier === "big" && item.kind !== "video") picture(item, "big", 0, c.signal).then(show, () => {}); }, (e: Error) => { if (e.name !== "AbortError" && !c.signal.aborted) this.setState({ bad: true }); });
  }
  /** A video, or the moving part of a Live Photo, plays in its tile while it is pointed at. */
  private async film(): Promise<void> {
    const { item, moving } = this.props;
    if (this.clip) { this.clip.stop = true; URL.revokeObjectURL(this.clip.url); this.clip = null; }
    if (!moving) return this.forceUpdate();
    const from = item.live ?? item;
    const f = await from.file();
    if (!this.props.moving || this.props.item !== item) return;
    this.clip = { url: URL.createObjectURL(item.meta?.motionAt && !item.live ? f.slice(item.meta.motionAt, undefined, "video/mp4") : f), stop: false };
    this.forceUpdate();
  }
  render(p: TileProps, s: TileState) {
    const { item: i, meta } = p;
    const what = i.kind === "video" ? "Video" : isLive(i) ? "Live photo" : "Photo";
    const badge = i.kind === "video" ? describeLength(i) : isRaw(i) ? (i.kind === "raw" ? i.ext.toUpperCase() : "RAW") : meta?.sphere ? "360" : meta?.animated ? "GIF" : "";
    return (
      <button type="button" class={`tile ${p.chosen ? "chosen" : ""} ${s.url ? "" : "empty"}`} data-i={p.index} tabIndex={p.current ? 0 : -1}
        aria-label={`${what}, ${i.name}, ${fullDate(p.taken)} ${clock(p.taken)}`} aria-pressed={p.choosing ? p.chosen : undefined}
        style={{ transform: `translate(${p.x}px,${p.y}px)`, width: `${p.w}px`, height: `${p.h}px`, "--tone": meta?.colour !== undefined ? `#${meta.colour.toString(16).padStart(6, "0")}` : undefined }}>
        <span class="tile-in">
          {s.url && <img src={s.url} alt="" draggable={false} decoding="async" />}
          {this.clip && p.moving && <video src={this.clip.url} muted autoplay loop playsInline />}
          {s.bad && !s.url && <span class="tile-bad">{i.ext.toUpperCase() || "?"}</span>}
          {p.marks && (badge || p.fav || isLive(i)) && (
            <span class="tile-marks">
              {p.fav && <Icon name="heart" size={15} fill />}
              {isLive(i) && <Icon name="live" size={16} />}
              {badge && <span>{badge === "GIF" ? i.ext.toUpperCase() : badge}</span>}
            </span>
          )}
        </span>
        <span class="tile-pick" data-pick aria-hidden="true">{p.chosen && <Icon name="check" size={17} weight={2.4} />}</span>
      </button>
    );
  }
}
