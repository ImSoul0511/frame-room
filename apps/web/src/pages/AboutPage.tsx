import { Link } from 'react-router-dom';
import { InfoNavigation } from '../components/InfoNavigation';
import portrait from '../assets/genres/portrait.webp';
import outdoors from '../assets/genres/outdoor.webp';
import family from '../assets/genres/family.webp';
import { useStrings } from '../lib/i18n';

export function AboutPage() {
  const t = useStrings();
  const c = t.curation;
  const steps = [
    [c.aboutStepOne, c.aboutStepOneDescription, '/inspiration', t.design.browsePhotos],
    [c.aboutStepTwo, c.aboutStepTwoDescription, '/explore', c.explore],
    [c.aboutStepThree, c.aboutStepThreeDescription, '/projects', t.project.title],
  ];
  return (
    <article className="about-story info-page">
      <InfoNavigation />
      <header className="about-spread">
        <div className="about-intro">
          <p className="eyebrow">{c.aboutKicker}</p>
          <h1>
            {c.aboutTitle} <em>{c.aboutAccent}</em>
          </h1>
          <p>{c.aboutDescription}</p>
          <Link className="button-link dark" to="/explore">
            {c.aboutExplore}
          </Link>
        </div>
        <div className="about-photographs">
          <Link to="/genres/portrait">
            <img src={portrait} alt="" />
            <span>01 &nbsp; / &nbsp; {t.genreLabels.portrait}</span>
          </Link>
          <Link to="/genres/outdoor">
            <img src={outdoors} alt="" />
            <span>02 &nbsp; / &nbsp; {t.genreLabels.outdoor}</span>
          </Link>
        </div>
      </header>
      <section className="about-process">
        <h2>{c.aboutSteps}</h2>
        <div className="about-chapters">
          {steps.map(([title, description, to, label], index) => (
            <section key={to}>
              <span className="info-number" aria-hidden="true">
                0{index + 1}
              </span>
              <h3>{title}</h3>
              <p>{description}</p>
              <Link className="info-link" to={to}>
                {label} <span aria-hidden="true">→</span>
              </Link>
            </section>
          ))}
        </div>
      </section>
      <figure className="about-note">
        <img src={family} alt="" loading="lazy" />
        <figcaption>
          <p className="eyebrow">{c.aboutExample}</p>
          <blockquote>{c.aboutQuote}</blockquote>
        </figcaption>
      </figure>
      <section className="about-provider">
        <h2>{c.aboutProvider}</h2>
        <div>
          <p>{c.aboutProviderText}</p>
          <Link className="info-link" to="/support">
            {t.site.support} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </article>
  );
}
