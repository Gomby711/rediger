import image from "@phosphor-icons/core/assets/regular/image.svg?raw";
import note from "@phosphor-icons/core/assets/regular/note.svg?raw";
import palette from "@phosphor-icons/core/assets/regular/palette.svg?raw";
import textH from "@phosphor-icons/core/assets/regular/text-h.svg?raw";
import textT from "@phosphor-icons/core/assets/regular/text-t.svg?raw";
import grid from "@phosphor-icons/core/assets/regular/squares-four.svg?raw";
import canvas from "@phosphor-icons/core/assets/regular/selection.svg?raw";
import cursor from "@phosphor-icons/core/assets/regular/cursor.svg?raw";
import pen from "@phosphor-icons/core/assets/regular/pencil-simple-line.svg?raw";
import star from "@phosphor-icons/core/assets/regular/star.svg?raw";
import starFill from "@phosphor-icons/core/assets/fill/star-fill.svg?raw";
import search from "@phosphor-icons/core/assets/regular/magnifying-glass.svg?raw";
import play from "@phosphor-icons/core/assets/regular/play.svg?raw";
import caret from "@phosphor-icons/core/assets/regular/caret-down.svg?raw";
import plus from "@phosphor-icons/core/assets/regular/plus.svg?raw";
import trash from "@phosphor-icons/core/assets/regular/trash.svg?raw";
import copy from "@phosphor-icons/core/assets/regular/copy.svg?raw";
import download from "@phosphor-icons/core/assets/regular/download-simple.svg?raw";
import undo from "@phosphor-icons/core/assets/regular/arrow-counter-clockwise.svg?raw";
import redo from "@phosphor-icons/core/assets/regular/arrow-clockwise.svg?raw";
import fit from "@phosphor-icons/core/assets/regular/corners-in.svg?raw";
import close from "@phosphor-icons/core/assets/regular/x.svg?raw";
import left from "@phosphor-icons/core/assets/regular/arrow-left.svg?raw";
import right from "@phosphor-icons/core/assets/regular/arrow-right.svg?raw";
import upload from "@phosphor-icons/core/assets/regular/upload-simple.svg?raw";
import clipboard from "@phosphor-icons/core/assets/regular/clipboard-text.svg?raw";
import check from "@phosphor-icons/core/assets/regular/check.svg?raw";
import pencil from "@phosphor-icons/core/assets/regular/pencil-simple.svg?raw";

const raw = { image, note, palette, textH, textT, grid, canvas, cursor, pen, star, starFill, search, play, caret, plus, trash, copy, download, undo, redo, fit, close, left, right, upload, clipboard, check, pencil };
export type IconName = keyof typeof raw;

/** An icon as inline SVG that takes the text colour and the font size. */
export const icon = (n: IconName) => raw[n].replace("<svg ", '<svg class="i" aria-hidden="true" ');
