// Khmer first, English under it, as on Cambodian official forms.
export function Heading({ level = 2, kh, children, id }) {
  const Tag = `h${level}`;
  return (
    <Tag className={`heading heading--${level}`} id={id}>
      <span className="heading__kh" lang="km">
        {kh}
      </span>
      <span className="heading__en">{children}</span>
    </Tag>
  );
}
