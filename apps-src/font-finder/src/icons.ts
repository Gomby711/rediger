import image from "@phosphor-icons/core/assets/regular/image.svg?raw";
import scan from "@phosphor-icons/core/assets/regular/scan.svg?raw";
import text from "@phosphor-icons/core/assets/regular/text-aa.svg?raw";
import copy from "@phosphor-icons/core/assets/regular/copy.svg?raw";
import open from "@phosphor-icons/core/assets/regular/arrow-square-out.svg?raw";
import swap from "@phosphor-icons/core/assets/regular/arrows-clockwise.svg?raw";
import check from "@phosphor-icons/core/assets/regular/check.svg?raw";
import search from "@phosphor-icons/core/assets/regular/magnifying-glass.svg?raw";
import sparkle from "@phosphor-icons/core/assets/regular/sparkle.svg?raw";
import cursor from "@phosphor-icons/core/assets/regular/selection.svg?raw";
import plus from "@phosphor-icons/core/assets/regular/plus.svg?raw";

const raw = { image, scan, text, copy, open, swap, check, search, sparkle, cursor, plus };
export type IconName = keyof typeof raw;

/** An icon as inline SVG that takes the text colour and the font size. */
export const icon = (n: IconName) => raw[n].replace("<svg ", '<svg class="i" aria-hidden="true" ');
