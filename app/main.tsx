//LIM_20261224 : 기존 업무 화면을 독립형 React 앱으로 시작
import React from 'react';
import {createRoot} from 'react-dom/client';
import './globals.css';
import Workspace from './workspace';
createRoot(document.getElementById('root')!).render(<Workspace/>);
