import { createFileRoute } from "@tanstack/react-router";
import { useRef } from "react";
import { ArrowRight, Headphones, Search } from "lucide-react";
import { Studio, type StudioApi } from "@/components/studio";
import { PRESETS, type PresetId } from "@/lib/audio";

export const Route = createFileRoute("/")({ component: Home });

const CARDS: { id: PresetId; image: string; crop: string }[] = [
  { id: "classic", image: "/pagoda.jpg", crop: "crop-a" },
  { id: "soft", image: "/pagoda.jpg", crop: "crop-b" },
  { id: "heavy", image: "/hero.jpg", crop: "crop-c" },
  { id: "spatial", image: "/hero.jpg", crop: "crop-d" },
];

function Home() {
  const api = useRef<StudioApi | null>(null);

  function openPreset(id: PresetId) {
    api.current?.applyPreset(id);
    document.getElementById("studio")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="aw">
      <header className="aw-hero" id="top">
        <img className="aw-hero-photo" src="/hero.jpg" alt="" />
        <div className="aw-hero-shade" />
        <nav className="aw-nav">
          <a className="aw-logo" href="#top">
            <span className="aw-mark" />
            AURAWARE
          </a>
          <ul className="aw-links">
            <li><a href="#top">Home</a></li>
            <li><a href="#studio">Studio</a></li>
            <li><a href="#modes">Modes</a></li>
            <li><a href="#listen">Listen</a></li>
          </ul>
          <a className="aw-iconbtn" href="#studio" aria-label="Open studio">
            <Search size={16} />
          </a>
        </nav>

        <div className="aw-hero-body">
          <div className="aw-hero-grid">
            <div>
              <p className="aw-kicker">Slowed · Reverb · Spatial</p>
              <h1 className="aw-title">
                SLOW
                <br />
                THE NIGHT
              </h1>
              <p className="aw-lead">
                A private studio in the browser. Slow the tempo, open the room, and let the sound walk around your head.
              </p>
            </div>
            <Studio apiRef={api} />
          </div>

          <div className="aw-features">
            <article>
              <h3>Bring any song</h3>
              <p>Drop a file. Decoding stays on this device — nothing is uploaded.</p>
              <button type="button" className="aw-more" onClick={() => api.current?.pick()}>
                <span /> Open a file
              </button>
            </article>
            <article>
              <h3>Shape the room</h3>
              <p>Speed, reverb, bass, and a pan that circles in 3D, 8D, or 16D.</p>
              <a className="aw-more" href="#studio">
                <span /> Enter the studio
              </a>
            </article>
            <article>
              <h3>Keep the take</h3>
              <p>Trim the edges, fade both ends, and export a stereo WAV.</p>
              <a className="aw-more" href="#modes">
                <span /> See the modes <ArrowRight size={14} />
              </a>
            </article>
          </div>
        </div>
      </header>

      <section className="aw-section" id="modes">
        <div className="aw-section-head">
          <p>and keep the feeling</p>
          <h2>POPULAR MODES</h2>
        </div>
        <div className="aw-cards">
          {CARDS.map((card) => {
            const preset = PRESETS.find((item) => item.id === card.id);
            if (!preset) return null;
            return (
              <button key={card.id} type="button" className="aw-card" onClick={() => openPreset(card.id)}>
                <img className={card.crop} src={card.image} alt="" />
                <span className="aw-card-copy">
                  <strong>{preset.label}</strong>
                  <em>{preset.blurb}</em>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="aw-close" id="listen">
        <img src="/hero.jpg" alt="" />
        <div className="aw-close-shade" />
        <div className="aw-close-copy">
          <h2>
            PLAY IT
            <br />
            SLOWER
          </h2>
          <p>Nightcore if you want it bright. Daycore if you want it heavy. Or leave it in the room and let it move.</p>
          <button type="button" className="aw-btn aw-btn-accent" onClick={() => api.current?.pick()}>
            <Headphones size={16} /> Start with a track
          </button>
        </div>
      </section>

      <footer className="aw-footer">AuraWave · audio stays in your browser</footer>
    </div>
  );
}
