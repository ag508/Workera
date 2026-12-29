export function Legal({ title, sections }: { title: string; sections: (string | string[])[][] }) {
  return (
    <article className="mx-auto max-w-[70ch] px-5 pt-12 pb-20 sm:px-8">
      <h1 className="text-3xl font-extrabold tracking-[-0.02em]">{title}</h1>
      {sections.map(([heading, paragraphs]) => (
        <section key={String(heading)} className="mt-9">
          <h2 className="text-lg">{heading}</h2>
          {(paragraphs as string[]).map((p) => <p key={p} className="mt-2 text-base text-slate">{p}</p>)}
        </section>
      ))}
    </article>
  );
}
