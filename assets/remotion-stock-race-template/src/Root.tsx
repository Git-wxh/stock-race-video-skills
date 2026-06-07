import "./index.css";
import {Composition} from "remotion";
import {StockRaceVideo} from "./Composition";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="StockRace"
        component={StockRaceVideo}
        durationInFrames={1800}
        fps={30}
        width={1080}
        height={1920}
      />
    </>
  );
};
