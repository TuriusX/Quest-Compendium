import React from 'react';
import { Gem } from 'lucide-react';

export const GlainIcon: React.FC<{ size?:number; className?:string; title?:string }> = ({size=15,className,title}) => (
  <Gem size={size} className={className} aria-label={title} aria-hidden={!title} color="var(--accent-color)" strokeWidth={1.8}/>
);
