import BrandMark from './BrandMark.jsx';

const navigationItems = [
  { label: 'AI Driving Instructor', href: '/instructor/', key: 'instructor' },
  { label: 'Parking Simulator', href: '/parking/', key: 'parking' },
  { label: 'Developer Portal', href: '/developer/', key: 'developer' },
];

export default function SiteNavigation({
  landing = false,
  active,
  onInstructor,
  onParking,
  adminUrl,
  action,
}) {
  const renderItem = ({ label, href, key }) => {
    const isActive = active === key;
    const className = isActive ? 'active' : undefined;
    const ariaCurrent = isActive ? 'page' : undefined;

    if (landing && key === 'instructor') {
      return <button key={key} type="button" onClick={onInstructor}>{label}</button>;
    }
    if (landing && key === 'parking') {
      return <button key={key} type="button" onClick={onParking}>{label}</button>;
    }

    return (
      <a key={key} className={className} href={href} aria-current={ariaCurrent}>
        {label}
      </a>
    );
  };

  return (
    <header className={landing ? 'landing-nav' : 'topbar unified-topbar'}>
      <a
        className={landing ? 'brand landing-brand' : 'brand'}
        href={landing ? '#top' : '/'}
        aria-label="DriveWise AI home"
      >
        <BrandMark />
        <span>DriveWise <small>AI</small></span>
      </a>
      <nav aria-label="Main navigation" className={landing ? undefined : 'unified-nav'}>
        {navigationItems.map(renderItem)}
      </nav>
      {landing ? action : adminUrl && (
        <a className="unified-admin" href={adminUrl} aria-label="Open Django admin">
          Admin <span>↗</span>
        </a>
      )}
    </header>
  );
}
