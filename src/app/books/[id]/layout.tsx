import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { Breadcrumb } from "./Breadcrumb";

/** Every book-level page gets the breadcrumb "My books / <Book> / <Page>". (Each page still checks access itself.) */
export default async function BookLayout({ children, params }: LayoutProps<"/books/[id]">) {
  const { id } = await params;
  const user = await getCurrentUser();
  const book = user ? await db.book.findFirst({ where: { id, userId: user.id }, select: { title: true } }) : null;
  return (
    <>
      {book && <Breadcrumb bookId={id} title={book.title} />}
      {children}
    </>
  );
}
