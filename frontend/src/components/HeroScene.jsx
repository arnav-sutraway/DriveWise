import { useEffect, useState } from 'react';

const LOOP_START_SECONDS = 0.8;

export default function HeroScene() {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => (
    typeof window !== 'undefined'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ));
  const [hasWideBackdrop, setHasWideBackdrop] = useState(() => (
    typeof window !== 'undefined'
      && window.matchMedia('(min-width: 651px)').matches
  ));
  const [videoUnavailable, setVideoUnavailable] = useState(false);
  const [loopTransition, setLoopTransition] = useState(false);
  const isStatic = prefersReducedMotion || videoUnavailable;

  useEffect(() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = (event) => setPrefersReducedMotion(event.matches);
    motionPreference.addEventListener('change', updatePreference);
    return () => motionPreference.removeEventListener('change', updatePreference);
  }, []);

  useEffect(() => {
    const wideLayout = window.matchMedia('(min-width: 651px)');
    const updateLayout = (event) => setHasWideBackdrop(event.matches);
    wideLayout.addEventListener('change', updateLayout);
    return () => wideLayout.removeEventListener('change', updateLayout);
  }, []);

  const startVideoAtLoopPoint = ({ currentTarget }) => {
    currentTarget.currentTime = LOOP_START_SECONDS;
  };

  const blendLoop = ({ currentTarget }) => {
    const nearEnd = currentTarget.currentTime >= currentTarget.duration - 0.35;
    const atLoopStart = currentTarget.currentTime <= LOOP_START_SECONDS + 0.15;
    if (nearEnd && !loopTransition) setLoopTransition(true);
    if (atLoopStart && loopTransition) setLoopTransition(false);
  };

  const restartVideo = ({ currentTarget }) => {
    currentTarget.currentTime = LOOP_START_SECONDS;
    currentTarget.play().catch(() => setVideoUnavailable(true));
  };

  return (
    <div className={`hero-visual${isStatic ? ' hero-visual--static' : ''}`} aria-hidden="true">
      <div className="hero-backdrop">
        <img className="hero-backdrop-poster" src="/images/hero-drive-poster.jpg" alt="" />
        {hasWideBackdrop && !isStatic && (
          <video
            className="hero-backdrop-video"
            autoPlay
            muted
            playsInline
            preload="metadata"
            poster="/images/hero-drive-poster.jpg"
            onLoadedMetadata={startVideoAtLoopPoint}
            onEnded={restartVideo}
            onError={() => setVideoUnavailable(true)}
          >
            <source src="/videos/hero-drive.mp4" type="video/mp4" />
          </video>
        )}
        <div className="hero-backdrop-shade" />
      </div>
      <div className="hero-foreground">
        <img
          className={`hero-poster${loopTransition ? ' hero-poster--visible' : ''}`}
          src="/images/hero-drive-poster.jpg"
          alt=""
        />
        {!prefersReducedMotion && !videoUnavailable && (
          <video
            className="hero-video"
            autoPlay
            muted
            playsInline
            preload="metadata"
            poster="/images/hero-drive-poster.jpg"
            onLoadedMetadata={startVideoAtLoopPoint}
            onTimeUpdate={blendLoop}
            onEnded={restartVideo}
            onError={() => setVideoUnavailable(true)}
          >
            <source src="/videos/hero-drive.mp4" type="video/mp4" />
          </video>
        )}
      </div>
    </div>
  );
}
