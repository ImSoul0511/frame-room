import { Link, useSearchParams } from 'react-router-dom';
import { Botanical, LeafBranch, WatercolorWash } from '../components/Botanical';
import { ApertureGenres } from '../features/catalog/ApertureGenres';
import { useStrings } from '../lib/i18n';

export function ExplorePage() {
  const t = useStrings();
  const [params] = useSearchParams();
  const project = params.get('project');
  const inspiration = project ? '/inspiration?' + new URLSearchParams({ project }) : '/inspiration';
  return (
    <div className="explore-page home-page">
      <section className="editorial-hero">
        <WatercolorWash />
        <LeafBranch className="hero-leaves-left" />
        <LeafBranch className="hero-leaves-right" />
        <Botanical className="hero-flower-left" meadow />
        <Botanical className="hero-flower-right" meadow />
        <div className="hero-content">
          <p className="eyebrow">{t.discovery.heroKicker}</p>
          <h1>
            {t.discovery.heroFirst}
            <em>{t.discovery.heroSecond}</em>
          </h1>
          <p className="hero-description">{t.discovery.heroDescription}</p>
          <Link className="button-link hero-cta emphasis-link" to={inspiration}>
            {t.design.browsePhotos}
          </Link>
        </div>
      </section>
      <ApertureGenres />
    </div>
  );
}
