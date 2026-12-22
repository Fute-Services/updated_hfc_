// import Quality from '../../videos/QualityConstruction.mp4'
import Go_BackButton from '../../components/GoBackButton';

export default function Arena_Quality() {
  return (
    <div className="relative w-screen h-screen flex justify-center items-center bg-black">
   
         {/* Wistia Video Wrapper */}
         <div className="w-full h-full max-h-screen flex justify-center items-center">
           {/* Offline copy of Wistia video 7endp743th */}
           <video
             src="/media/videos/Arena/Arena_Quality.mp4"
             title="Arena Quality"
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
   