// Hangs the polaroids on a red thread between the two antennas.
import { byId } from "./dom";

type Point = [x: number, y: number];
const PHONE = matchMedia("(max-width: 760px)");

export function hang() {
  const hero = byId("hero").getBoundingClientRect();
  const photos = [...byId("photos").children] as HTMLElement[];
  const phone = PHONE.matches;
  const top = (id: string): Point => {
    const pole = byId(id).getBoundingClientRect();
    return [pole.x + pole.width / 2 - hero.x, pole.y - hero.y + pole.height * 0.03];
  };
  let from = top("pole-left");
  let to = top("pole-right");
  // A phone is narrower than the gap between the roofs, so the thread runs off both edges.
  if (phone) {
    from = [-14, from[1] + 6];
    to = [hero.width + 14, to[1] + 12];
  }
  const sag = phone ? 26 : 34;
  const low: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + sag * 2];
  const along = (t: number, axis: 0 | 1) => (1 - t) ** 2 * from[axis] + 2 * t * (1 - t) * low[axis] + t ** 2 * to[axis];

  const width = phone
    ? Math.min(104, (hero.width - 22) / photos.length - 7)
    : Math.min(152, (to[0] - from[0]) / photos.length - 26);
  photos.forEach((photo, i) => {
    const t = 0.05 + (0.9 * (i + 0.5)) / photos.length;
    photo.style.setProperty("--w", `${width}px`);
    photo.style.left = `${along(t, 0) - width / 2}px`;
    photo.style.top = `${along(t, 1) - 1}px`;
  });
  byId("thread").firstElementChild?.setAttribute("d", `M${from}Q${low} ${to}`);
}
