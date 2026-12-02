import React from "react";
import { AbsoluteFill, Audio, OffthreadVideo, staticFile, useCurrentFrame, interpolate } from "remotion";
import manifest from "../maximo-media.json";

export const BrollComposition: React.FC = () => {
  const frame = useCurrentFrame();
  const titleOpacity = interpolate(frame, [0, 20, 120, 150], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const videoAsset = manifest.assets.find((a) => a.mime.startsWith("video/"));
  const audioAsset = manifest.assets.find((a) => a.mime.startsWith("audio/"));

  return (
    <AbsoluteFill style={{ backgroundColor: "#070b09" }}>
      {videoAsset && (
        <OffthreadVideo
          muted
          src={staticFile(`media/${videoAsset.filename}`)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      )}
      {audioAsset && <Audio src={staticFile(`media/${audioAsset.filename}`)} volume={0.75} />}
      <AbsoluteFill
        style={{
          justifyContent: "flex-end",
          padding: 72,
          background: "linear-gradient(180deg, rgba(7,11,9,0) 45%, rgba(7,11,9,0.82) 100%)",
          opacity: titleOpacity,
        }}
      >
        <h1 style={{ color: "#f3f7f4", fontSize: 64, fontFamily: "Inter, sans-serif", margin: 0 }}>
          Built with Maximo Media
        </h1>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
