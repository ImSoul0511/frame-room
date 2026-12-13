import { Link } from 'react-router-dom';
import { InfoNavigation } from '../components/InfoNavigation';
import support from '../assets/genres/outdoor2.webp';
import community from '../assets/genres/yearbook.webp';
import privacy from '../assets/genres/portrait2.webp';
import { useLanguage, useStrings } from '../lib/i18n';
import { guides, type GuideTopic } from '../locales/guides';

const photos = { support, community, privacy };

export function GuidePage({ topic }: { topic: GuideTopic }) {
  const { language } = useLanguage();
  const s = useStrings().site;
  const { intro, sections } = guides[language][topic];
  return (
    <article className="site-guide info-page">
      <InfoNavigation />
      <header className="info-hero">
        <div>
          <p className="eyebrow">FrameRoom / {s.resources}</p>
          <h1>{s[topic]}</h1>
          <p>{intro}</p>
        </div>
        <img src={photos[topic]} alt="" />
      </header>
      <div className="guide-layout">
        <nav className="guide-contents" aria-label={s.onThisPage}>
          <p className="eyebrow">{s.onThisPage}</p>
          {sections.map(({ title }, index) => (
            <a key={index} href={`#${topic}-${index}`}>
              <span aria-hidden="true">0{index + 1}</span>
              {title}
            </a>
          ))}
        </nav>
        <div className="guide-sections">
          {sections.map(({ title, paragraphs, example, action }, index) => (
            <section id={`${topic}-${index}`} key={index} tabIndex={-1}>
              <h2>
                <span className="info-number" aria-hidden="true">
                  0{index + 1}
                </span>
                {title}
              </h2>
              {paragraphs.map((text) => (
                <p key={text}>{text}</p>
              ))}
              {example && <blockquote>{example}</blockquote>}
              {action && (
                <Link className="info-link" to={action.to}>
                  {action.label} <span aria-hidden="true">→</span>
                </Link>
              )}
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}
