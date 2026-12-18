export function PhotoFilename({ name }: { name: string }) {
  const dot = name.lastIndexOf('.');
  const hasExtension = dot > 0 && dot < name.length - 1;
  return (
    <span className="photo-filename">
      <span className="photo-filename-stem">{hasExtension ? name.slice(0, dot) : name}</span>
      {hasExtension && <span className="photo-filename-extension">{name.slice(dot)}</span>}
    </span>
  );
}
