import { app, prefer, type State } from "../app/state";
import { useStore } from "../core/store";
import { LAST_RUNG, RUNG_NAMES } from "../grid/layout";
import { Pick, Slider, Switch } from "../ui/parts";
import { look } from "../viewer/Viewer";

/** The right room: how things are shown. It sits at the side so its effect can be watched. */
export function ViewOptions(p: { viewer: boolean }) {
  const s = useStore(app, (x: State) => x), v = useStore(look, (x) => x);
  if (p.viewer) return (
    <div class="view-options">
      <Switch label="Photos along the bottom" on={v.strip} onChange={(strip) => look.set({ strip })} />
      <Switch label="Videos start by themselves" on={s.autoplay} onChange={(autoplay) => prefer({ autoplay })} />
      <Pick label="Slideshow, seconds each" value={v.seconds} options={[[2, "2"], [4, "4"], [7, "7"], [12, "12"]]} onChange={(seconds) => look.set({ seconds })} />
      <Switch label="Start again at the end" on={v.loop} onChange={(loop) => look.set({ loop })} />
    </div>
  );
  const dated = s.order === "newest" || s.order === "oldest";
  return (
    <div class="view-options">
      <Slider label="Zoom" min={0} max={LAST_RUNG - (dated ? 0 : 1)} value={LAST_RUNG - (dated ? 0 : 1) - Math.min(s.rung, LAST_RUNG - (dated ? 0 : 1))} show={RUNG_NAMES[Math.min(s.rung, LAST_RUNG - (dated ? 0 : 1))]} onInput={(n) => prefer({ rung: LAST_RUNG - (dated ? 0 : 1) - n })} testid="zoom-slider" />
      <Pick label="Order" value={s.order} options={[["newest", "Newest"], ["oldest", "Oldest"], ["name", "Name"], ["size", "Size"]]} onChange={(order) => prefer({ order })} />
      <Pick label="Shape" value={s.squares ? "square" : "whole"} options={[["whole", "Whole photo"], ["square", "Square"]]} onChange={(x) => prefer({ squares: x === "square" })} />
      <Switch label="Timeline at the edge" on={s.timeline} onChange={(timeline) => prefer({ timeline })} />
      <Switch label="Videos play in place" on={s.autoplay} onChange={(autoplay) => prefer({ autoplay })} />
      <Pick label="Light or dark" value={s.theme} options={[["system", "Automatic"], ["light", "Light"], ["dark", "Dark"]]} onChange={(theme) => prefer({ theme })} />
    </div>
  );
}
