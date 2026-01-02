import React from 'react';
import silagungLogo from '../assets/Silagung.svg';

export default function Logo() {
  return (
    <div className="flex items-center">
      <img
        src={silagungLogo}
        alt="SiLagung"
        className="shrink-0 object-contain"
        style={{ width: "clamp(56px, 10vw, 140px)",height: "clamp(56px, 10vw, 140px)",}}
      />
    </div>
  );
}