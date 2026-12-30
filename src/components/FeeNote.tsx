import { feeNote } from "@/lib/bookPrice";
import { cx } from "./ui";

/** The line under a list of prices that says which ones include a fee. Shows nothing when none do. */
export default function FeeNote({ books, className }: { books: string[]; className?: string }) {
  const text = feeNote(books);
  return text ? <p className={cx("whitespace-nowrap text-[11.5px] text-dim", className)} title="The site adds the fee to these prices, so they look a little worse than in the app.">{text}</p> : null;
}
