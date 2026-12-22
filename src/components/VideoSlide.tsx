import  { forwardRef } from "react";

// Offline copy of Wistia video gjqpm13f05
const VideoSlide = forwardRef<HTMLVideoElement>((props, ref) => (
  <video
    ref={ref}
    src="/media/videos/Club_House/Club_House_Video.mp4"
    autoPlay
    muted
    playsInline
    controls
    preload="metadata"
    style={{ width: "100%", height: "650px", objectFit: "contain", background: "#000" }}
    title="Club House Video"
    {...props}
  />
));

export default VideoSlide;
