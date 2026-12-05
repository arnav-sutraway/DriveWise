import { useState } from 'react';
import { CoachChat } from './index.js';
import IntersectionScene from './IntersectionScene.jsx';
import ParkingSimulator from './ParkingSimulator.jsx';
import HeroScene from './HeroScene.jsx';
import BrandMark from './BrandMark.jsx';

// In development Vite (port 5173) and Django (port 8000) are separate servers; in production Django serves both.
const ADMIN_URL = import.meta.env.DEV ? 'http://127.0.0.1:8000/admin/' : '/admin/';

function ArrowIcon({ direction = 'up-right' }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      {direction === 'down'
        ? <path d="M8 2.75v10.5M3.5 8.75 8 13.25l4.5-4.5" />
        : <path d="M4.25 11.75 11.75 4.25M5.5 4.25h6.25v6.25" />}
    </svg>
  );
}

export default function LearningWorkspace() {
  const [landing, setLanding] = useState(true);
  const [experience, setExperience] = useState('lesson');
  const [scenarioId, setScenarioId] = useState('four_way_stop');
  const [parkingScenarioId, setParkingScenarioId] = useState('parallel');
  const [parkingOpened, setParkingOpened] = useState(false);
  const [parkingAutoPlayRequest, setParkingAutoPlayRequest] = useState(false);
  const [intersectionAutoPlayKey, setIntersectionAutoPlayKey] = useState(0);
  const [routeTransitioning, setRouteTransitioning] = useState(false);

  const revealParking = () => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    });
  };

  const changeExperience = (nextExperience) => {
    setRouteTransitioning(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setExperience(nextExperience);
        setRouteTransitioning(false);
      });
    });
  };

  const returnToLanding = () => {
    setRouteTransitioning(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setLanding(true);
        setRouteTransitioning(false);
      });
    });
  };

  const handleVisualization = (visualization) => {
    if (visualization.scene === 'intersection') {
      setScenarioId(visualization.scenario_id);
      // Switch directly: the route transition unmounts CoachChat and drops its pending answer.
      setExperience('lesson');
      setIntersectionAutoPlayKey((current) => current + 1);
      return;
    }

    setParkingScenarioId(visualization.scenario_id);
    setParkingOpened(true);
    setParkingAutoPlayRequest(true);
    setExperience('parking');
    revealParking();
  };

  const openParkingSimulator = () => {
    setParkingOpened(false);
    setParkingAutoPlayRequest(false);
    setRouteTransitioning(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setLanding(false);
        setExperience('parking');
        setRouteTransitioning(false);
        revealParking();
      });
    });
  };

  const selectParkingScenario = (nextScenarioId) => {
    setParkingScenarioId(nextScenarioId);
    setParkingOpened(true);
    setParkingAutoPlayRequest(false);
  };

  const startLearning = (section = 'conversation') => {
    setRouteTransitioning(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setLanding(false);
        setExperience('lesson');
        setRouteTransitioning(false);
        document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  };

  if (routeTransitioning) {
    return <div className="route-transition" aria-hidden="true" />;
  }

  if (landing) {
    return (
      <div className="app-shell landing-shell" id="top">
        <header className="landing-nav">
          <a className="brand landing-brand" href="#top" aria-label="DriveWise AI home">
            <BrandMark />
            <span>DriveWise <small>AI</small></span>
          </a>
          <nav aria-label="Main navigation">
            <button type="button" onClick={() => startLearning('conversation')}>AI instructor</button>
            <button type="button" onClick={() => startLearning('scene')}>Driving simulator</button>
            <button type="button" onClick={openParkingSimulator}>Parking simulator</button>
            <a href="/developer/">Developer portal</a>
          </nav>
          <button type="button" className="landing-start" onClick={() => startLearning('conversation')}>
            Start learning <span aria-hidden="true"><ArrowIcon /></span>
          </button>
        </header>

        <main className="landing-main">
          <section className="cinematic-hero" aria-labelledby="landing-title">
            <div className="hero-sky" aria-hidden="true">
              <span className="sun-glow" />
              <span className="distant-cloud cloud-one" />
              <span className="distant-cloud cloud-two" />
            </div>
            <HeroScene />
            <div className="hero-vignette" aria-hidden="true" />
            <div className="cinematic-copy">
              <p className="landing-eyebrow"><span />DRIVER EDUCATION, RETHINKED</p>
              <h1 id="landing-title">Learn to drive.<br /><em>Before you hit the road.</em></h1>
              <p className="landing-lede">Ask driving questions, understand real situations, and see the rules demonstrated in interactive 3D.</p>
              <div className="landing-actions">
                <button type="button" className="landing-primary" onClick={() => startLearning('conversation')}>Start learning <span aria-hidden="true"><ArrowIcon /></span></button>
                <button type="button" className="landing-secondary" onClick={() => startLearning('scene')}>Explore simulators <span aria-hidden="true"><ArrowIcon direction="down" /></span></button>
              </div>
            </div>
            <div className="hero-coordinate" aria-hidden="true">
              <span>34.0522° N</span>
              <span>118.2437° W</span>
            </div>
            <a className="hero-scroll" href="#learn" aria-label="Scroll to learn more"><span />Explore</a>
          </section>

          <section className="editorial-section learn-section" id="learn">
            <div className="editorial-copy">
              <p className="editorial-kicker">01 / AI DRIVING INSTRUCTOR</p>
              <h2>Ask the question.<br />Understand the road.</h2>
              <p>Get clear, practical guidance grounded in driving resources, then open the relevant situation in a 3D demonstration.</p>
              <button type="button" className="text-action" onClick={() => startLearning('conversation')}>Ask the coach <span aria-hidden="true"><ArrowIcon /></span></button>
            </div>
            <div className="chat-preview" aria-label="Example driving coach conversation">
              <div className="preview-top">
                <BrandMark className="brand-logo-avatar" />
                <div><strong>DriveWise coach</strong><span>Four-way stop guidance</span></div>
                <span className="preview-status"><i /> Practice mode</span>
              </div>
              <div className="preview-question"><span>You</span><p>When do I go at a four-way stop?</p></div>
              <div className="preview-answer">
                <span className="preview-answer-label">DriveWise coach</span>
                <p>Come to a complete stop, then yield to any vehicle that arrived first. If two vehicles arrive together, the vehicle on the right generally goes first.</p>
                <div className="preview-citation">Georgia Driver’s Manual <span>Source reference</span></div>
              </div>
              <div className="preview-input"><span>Ask about a driving rule…</span><button type="button" aria-label="Ask">↗</button></div>
            </div>
          </section>

          <section className="editorial-section simulator-section">
            <div className="simulator-preview" id="landing-simulator">
              <figure className="intersection-preview">
                <img
                  src="/images/intersection-preview.webp"
                  alt="Cars and pedestrians at an urban intersection with marked lanes and traffic signals"
                  loading="lazy"
                />
                <figcaption className="preview-photo-credit">
                  Photo by <a href="https://unsplash.com/photos/people-walk-on-a-city-street-near-buildings-JW2I_a6UqZI" target="_blank" rel="noreferrer">Zoshua Colah</a> / Unsplash
                </figcaption>
              </figure>
            </div>
            <div className="editorial-copy">
              <p className="editorial-kicker">02 / INTERACTIVE DEMONSTRATIONS</p>
              <h2>See it.<br />Understand it.<br />Practice it.</h2>
              <p>Follow right-of-way decisions, vehicle positions, and timing in a focused intersection walkthrough.</p>
              <button type="button" className="text-action" onClick={() => startLearning('scene')}>Open driving simulator <span aria-hidden="true"><ArrowIcon /></span></button>
            </div>
          </section>

          <section className="editorial-section parking-section">
            <div className="editorial-copy">
              <p className="editorial-kicker">03 / PARKING PRACTICE</p>
              <h2>Every space.<br />A clearer sequence.</h2>
              <p>Move through parallel, perpendicular, reverse, and angle parking with a visual path and step-by-step guidance.</p>
              <button type="button" className="text-action" onClick={openParkingSimulator}>Open parking simulator <span aria-hidden="true"><ArrowIcon /></span></button>
            </div>
            <figure className="parking-preview">
              <img
                src="/images/parallel-parking-preview.webp"
                alt="Cars parked along a narrow curbside street, illustrating parallel parking"
                loading="lazy"
              />
              <div className="parking-preview-label"><span>Learning sequence</span><strong>Parallel parking</strong></div>
              <figcaption className="preview-photo-credit">
                Photo by <a href="https://unsplash.com/photos/parked-cars-along-narrow-street-hThwZhGOZ3Y" target="_blank" rel="noreferrer">Mo Darasi</a> / Unsplash
              </figcaption>
            </figure>
          </section>

          <section className="landing-final">
            <p className="editorial-kicker">READY WHEN YOU ARE</p>
            <h2>Build confidence<br />before the road does.</h2>
            <button type="button" className="landing-primary" onClick={() => startLearning('conversation')}>Start learning <span aria-hidden="true"><ArrowIcon /></span></button>
          </section>
        </main>
        <footer><span className="footer-brand">DriveWise <small>AI</small></span><span>Practice makes safer decisions. <i>Always follow local traffic laws.</i></span><span className="footer-local"><i />Local practice experience</span></footer>
      </div>
    );
  }

  return (
    <div className="app-shell unified-app">
      <header className="topbar unified-topbar">
        <a className="brand" href="#top" aria-label="DriveWise AI home" onClick={(event) => { event.preventDefault(); returnToLanding(); }}>
          <BrandMark /><span>DriveWise <small>AI</small></span>
        </a>
        <nav className="unified-nav" aria-label="Application navigation">
          <button type="button" onClick={returnToLanding}>Home</button>
          <button
            type="button"
            className={experience === 'lesson' ? 'active' : ''}
            onClick={() => changeExperience('lesson')}
          >
            AI Instructor
          </button>
          <button
            type="button"
            onClick={() => {
              changeExperience('lesson');
              window.requestAnimationFrame(() => document.getElementById('scene')?.scrollIntoView({ behavior: 'smooth' }));
            }}
          >
            Driving Simulator
          </button>
          <button
            type="button"
            className={experience === 'parking' ? 'active' : ''}
            onClick={openParkingSimulator}
          >
            Parking Simulator
          </button>
          <a href="/developer/">Developer Portal</a>
        </nav>
        <a className="unified-admin" href={ADMIN_URL} aria-label="Open Django admin">Admin <span>↗</span></a>
      </header>
      <main id="top">
        {experience === 'lesson' ? (
          <>
            <section className="instructor-header" id="studio">
              <div>
                <p className="section-kicker">DRIVEWISE LEARNING / 01</p>
                <h1>AI Driving Instructor</h1>
              </div>
              <div className="lesson-context">
                <span>Current lesson</span>
                <strong>Four-way stop fundamentals</strong>
              </div>
            </section>
          </>
        ) : (
          <section className="parking-welcome">
            <div>
              <span className="section-kicker">DRIVING SKILLS</span>
              <h1>{parkingOpened ? 'Parking, made easier to see.' : 'Choose a parking exercise.'}</h1>
              <p>Explore a maneuver, follow the path, and pause on any step to learn at your own pace.</p>
            </div>
            <button type="button" className="parking-back-button" onClick={() => changeExperience('lesson')}>
              ← Back to Learning Studio
            </button>
          </section>
        )}

        <div className={`workspace-grid${experience === 'parking' ? ' parking-workspace' : ''}`}>
          <div className="coach-slot" hidden={experience !== 'lesson'}>
            <CoachChat onVisualization={handleVisualization} />
          </div>
          {experience === 'lesson' ? (
            <IntersectionScene
              scenarioId={scenarioId}
              autoPlayKey={intersectionAutoPlayKey}
            />
          ) : (
            <ParkingSimulator
              scenarioId={parkingScenarioId}
              onScenarioChange={setParkingScenarioId}
              showSelector={!parkingOpened}
              onSelectScenario={selectParkingScenario}
              onBackToSelector={() => setParkingOpened(false)}
              autoPlayRequest={parkingAutoPlayRequest}
              onAutoPlayRequestConsumed={() => setParkingAutoPlayRequest(false)}
            />
          )}
        </div>

      </main>
      <footer><span className="footer-brand">DriveWise <small>AI</small></span><span>Practice makes safer decisions. <i>Always follow local traffic laws.</i></span><span className="footer-local"><i />Local practice experience</span></footer>
    </div>
  );
}
