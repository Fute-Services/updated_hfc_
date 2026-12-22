
import Go_BackButton from "../../components/GoBackButton";
export default function Arena_Walkthrough() {

  return (
    <div className="relative w-screen h-screen flex justify-center items-center bg-black">

      {/* Wistia Video Wrapper */}
      <div className="w-full h-full max-h-screen flex justify-center items-center">
        {/* Offline copy of Wistia video npwd8k3xfh */}
        <video
          src="/media/videos/Arena/Arena_Walkthrough.mp4"
          title="Arena Walkthrough"
          controls
          playsInline
          preload="metadata"
          className="w-full h-full max-h-screen object-contain bg-black"
        />
      </div>

      <Go_BackButton />
    </div>
  );
}
