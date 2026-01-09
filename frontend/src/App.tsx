import './index.css';
import { TopBar } from './components/TopBar';
import { LeftPanel } from './components/LeftPanel';
import { VideoPlayer } from './components/VideoPlayer';
import { Timeline } from './components/Timeline';
import { RightPanel } from './components/RightPanel';

function App() {
  return (
    <div className="h-screen w-screen flex flex-col bg-background text-white overflow-hidden">
      {/* Top Bar */}
      <TopBar />

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Panel - Detected Items */}
        <LeftPanel />

        {/* Center - Video Player + Timeline */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <VideoPlayer />
          <Timeline />
        </div>

        {/* Right Panel - Details */}
        <RightPanel />
      </div>
    </div>
  );
}

export default App;
