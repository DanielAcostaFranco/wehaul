import { Suspense, lazy } from 'react';

// The map library is large, so it only downloads when a map is first shown.
const AddressMap = lazy(() => import('./AddressMap.jsx'));

export default function LazyMap(props) {
  return <Suspense fallback={<div className="map-wrapper map-placeholder" aria-label="Loading map"><div className="address-map skeleton" /></div>}>
    <AddressMap {...props} />
  </Suspense>;
}
