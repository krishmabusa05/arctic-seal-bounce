export function TitleEmblem() {
  return (
    <div className="flex flex-col items-center select-none pointer-events-none">
      <img
        src="/logo-emblem.png"
        alt="Arctic Seal Bounce"
        width={823}
        height={571}
        draggable={false}
        className="w-[235px] sm:w-[275px] md:w-[305px] max-h-[34vh] h-auto object-contain drop-shadow-[0_6px_14px_rgba(8,36,64,0.36)]"
      />
    </div>
  );
}
