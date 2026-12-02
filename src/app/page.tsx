import Link from 'next/link';

const features = [
  {
    title: 'Discover',
    description:
      'Browse a curated catalog of technology products and find exactly what fits your needs.',
  },
  {
    title: 'Compare',
    description:
      'Put options side by side with clear specs and pricing so you can decide with confidence.',
  },
  {
    title: 'Connect',
    description:
      'Reach the right seller or service provider in a couple of clicks — no phone tag required.',
  },
];

export default function Home() {
  return (
    <main className="min-h-screen">
      <header className="border-b bg-white/80 backdrop-blur">
        <div className="container flex h-16 items-center justify-between">
          <span className="text-lg font-bold tracking-tight">OneTechLink</span>
          <nav className="flex items-center gap-6 text-sm text-muted-foreground">
            <Link href="#" className="transition-colors hover:text-foreground">
              Products
            </Link>
            <Link href="#" className="transition-colors hover:text-foreground">
              About
            </Link>
            <Link
              href="#"
              className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              Get started
            </Link>
          </nav>
        </div>
      </header>

      <section className="container flex flex-col items-center gap-6 py-24 text-center">
        <span className="rounded-full border bg-white px-4 py-1 text-xs font-medium text-muted-foreground">
          Welcome to OneTechLink
        </span>
        <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
          The simplest way to find and connect with tech that works for you
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          One place to discover, compare, and connect — built to save you time
          from search to purchase.
        </p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-4">
          <Link
            href="#"
            className="rounded-lg bg-primary px-6 py-3 font-medium text-primary-foreground shadow-card transition-all hover:shadow-card-hover"
          >
            Explore products
          </Link>
          <Link
            href="#"
            className="rounded-lg border bg-white px-6 py-3 font-medium transition-colors hover:bg-muted"
          >
            Learn more
          </Link>
        </div>
      </section>

      <section className="container grid gap-6 pb-24 sm:grid-cols-3">
        {features.map((feature) => (
          <div
            key={feature.title}
            className="rounded-xl border bg-card p-6 shadow-card transition-shadow hover:shadow-card-hover"
          >
            <h2 className="mb-2 text-lg font-semibold">{feature.title}</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {feature.description}
            </p>
          </div>
        ))}
      </section>

      <footer className="border-t bg-white">
        <div className="container flex h-16 items-center justify-center text-sm text-muted-foreground">
          © {new Date().getFullYear()} OneTechLink. All rights reserved.
        </div>
      </footer>
    </main>
  );
}
