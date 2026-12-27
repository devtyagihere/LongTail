import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-24 text-center">
      <p className="label">404</p>
      <h1 className="display mt-3 text-6xl">Off the end of the curve.</h1>
      <p className="mt-4 text-mute">There is nothing at this address.</p>
      <Link href="/" className={buttonClass('primary', 'lg', 'mt-8')}>
        Back to the start
      </Link>
    </main>
  );
}
