import Image from "next/image";

/**
 * Официальный знак Able ID (theable.tech). Логотип белый, поэтому на светлых
 * поверхностях держим его на тёмной плашке — на тёмной теме она незаметна.
 */
export function AbleLogo({ className = "h-5" }: { className?: string }) {
  return (
    <Image
      src="/brand/ableid.svg"
      alt="Able ID"
      width={167}
      height={40}
      className={`w-auto ${className}`}
      priority={false}
    />
  );
}
