import search from "@phosphor-icons/core/assets/regular/magnifying-glass.svg?raw";
import caret from "@phosphor-icons/core/assets/regular/caret-down.svg?raw";
import left from "@phosphor-icons/core/assets/regular/arrow-left.svg?raw";
import right from "@phosphor-icons/core/assets/regular/arrow-right.svg?raw";
import check from "@phosphor-icons/core/assets/regular/check-circle.svg?raw";
import checkFill from "@phosphor-icons/core/assets/fill/check-circle-fill.svg?raw";
import open from "@phosphor-icons/core/assets/regular/arrow-up-right.svg?raw";
import play from "@phosphor-icons/core/assets/fill/play-fill.svg?raw";
import home from "@phosphor-icons/core/assets/regular/squares-four.svg?raw";
import ruler from "@phosphor-icons/core/assets/regular/ruler.svg?raw";
import image from "@phosphor-icons/core/assets/regular/image.svg?raw";
import magic from "@phosphor-icons/core/assets/regular/magic-wand.svg?raw";
import motion from "@phosphor-icons/core/assets/regular/film-strip.svg?raw";
import layout from "@phosphor-icons/core/assets/regular/layout.svg?raw";
import camera from "@phosphor-icons/core/assets/regular/aperture.svg?raw";
import palette from "@phosphor-icons/core/assets/regular/palette.svg?raw";
import sparkle from "@phosphor-icons/core/assets/regular/sparkle.svg?raw";
import close from "@phosphor-icons/core/assets/regular/x.svg?raw";

const raw = { search, caret, left, right, check, checkFill, open, play, home, ruler, image, magic, motion, layout, camera, palette, sparkle, close };
export type IconName = keyof typeof raw;

/** An icon as inline SVG that takes the text colour and the font size. */
export const icon = (n: IconName) => raw[n].replace("<svg ", '<svg class="i" aria-hidden="true" ');
