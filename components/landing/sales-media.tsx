import Image from "next/image";
import type { SalesContent } from "@/lib/system-pages";

export function SalesMedia({ content }: { content: SalesContent }) {
  const image = content.image && /^\/commercial\/[a-zA-Z0-9_-]+\.(avif|webp|png|jpe?g)$/i.test(content.image) ? content.image : null;
  const video = content.video && /^\/commercial\/[a-zA-Z0-9_-]+\.(mp4|webm)$/i.test(content.video) ? content.video : null;
  if (!image && !video) return null;
  return <figure className="lp-sales-media">
    {video ? <video src={video} poster={image ?? undefined} controls preload="none" aria-label="Vídeo do Kalend" />
      : image && <Image src={image} alt="Apresentação do Kalend" width={720} height={480} sizes="(max-width: 740px) 100vw, 50vw" />}
  </figure>;
}
