import Go_BackButton from "../../components/GoBackButton";

export default function Project_Status() {
  return (<>
  <Go_BackButton/>
    <div className="w-full h-screen bg-black">
      <div className="relative w-full h-full">
        {/* Offline copy of Vimeo video 1185851711 */}
        <video
          src="/media/videos/Arena/Arena_Project_Status.mp4"
          className="w-full h-full object-contain bg-black"
          autoPlay
          muted
          loop
          controls
          playsInline
          title="Project Status"
        />
      </div>
    </div>
    </>
  );
}