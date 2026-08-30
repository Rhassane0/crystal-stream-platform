"use client";

import Image from "next/image";
import { useEffect } from "react";

export function MemberLoader({ onComplete }: { onComplete: () => void }) {
  useEffect(() => {
    document.body.classList.add("member-loading");
    const timer = window.setTimeout(onComplete, 2850);
    return () => {
      document.body.classList.remove("member-loading");
      window.clearTimeout(timer);
    };
  }, [onComplete]);

  return (
    <div
      className="crystal-loader"
      role="status"
      aria-label="Loading Crystal Stream"
    >
      <div className="loader-stars" aria-hidden>
        {Array.from({ length: 28 }, (_, index) => (
          <i
            key={index}
            style={{
              left: `${(index * 37 + 11) % 97}%`,
              top: `${(index * 53 + 7) % 94}%`,
              width: `${index % 4 === 0 ? 3 : 1.5}px`,
              height: `${index % 4 === 0 ? 3 : 1.5}px`,
              animationDelay: `${(index % 7) * 0.21}s`,
            }}
          />
        ))}
      </div>
      <div className="loader-bloom" />
      <div className="loader-gem-scene">
        <span className="loader-shard shard-one" />
        <span className="loader-shard shard-two" />
        <span className="loader-shard shard-three" />
        <span className="loader-shard shard-four" />
        <div className="loader-gem">
          <div className="loader-gem-spin">
            <span className="loader-core" />
            <Image
              src="/brand-logo.png"
              alt="Crystal Stream"
              width={112}
              height={112}
              priority
            />
          </div>
          <i className="loader-orbit orbit-a" />
          <i className="loader-orbit orbit-b" />
          <i className="loader-orbit orbit-c" />
        </div>
        <div className="loader-flare" />
      </div>
      <div className="loader-word" aria-hidden>
        {"CRYSTAL".split("").map((letter, index) => (
          <span
            style={{ animationDelay: `${1 + index * 0.08}s` }}
            key={`${letter}-${index}`}
          >
            {letter}
          </span>
        ))}
      </div>
      <div className="loader-stream">STREAM</div>
      <div className="loader-tag">حيث تلتقي السينما بالنقاء</div>
      <div className="loader-track">
        <span />
      </div>
    </div>
  );
}
