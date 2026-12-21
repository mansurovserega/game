import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

export function AvatarGallery({
  children,
  sources = [],
  fallback,
}: {
  children: ReactNode;
  sources?: string[];
  fallback: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const current = sources.length ? index % sources.length : 0;
  const multiple = sources.length > 1;
  function select(i: number) {
    setFailed(false);
    setIndex(i);
  }
  return (
    <>
      <button
        className="visitor-face"
        aria-label="Увеличить аватар"
        onClick={() => {
          select(0);
          const viewer = dialog.current;
          if (!viewer) return;
          viewer.setAttribute("autofocus", "");
          viewer.showModal();
          viewer.focus({ preventScroll: true });
        }}
      >
        {children}
      </button>
      <dialog ref={dialog} className="avatar-gallery" aria-label="Фотографии">
        <button
          className="gallery-back"
          aria-label="Назад"
          onClick={() => dialog.current?.close()}
        >
          <ArrowLeft size={21} />
        </button>
        {multiple && (
          <span>
            {current + 1} / {sources.length}
          </span>
        )}
        <button
          className="gallery-image"
          aria-label={multiple ? "Следующее фото" : "Фотография"}
          onClick={() => {
            if (multiple) select((current + 1) % sources.length);
          }}
        >
          {sources.length && !failed ? (
            <img
              key={sources[current]}
              src={sources[current]}
              onError={() => setFailed(true)}
              alt={"Фото " + (current + 1)}
            />
          ) : (
            fallback
          )}
        </button>
      </dialog>
    </>
  );
}
