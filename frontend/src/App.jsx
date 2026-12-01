import { downloadFailed, reportFetch } from './auth/api';
import useReportSheetHeight from './hooks/useReportSheetHeight';
import SalesSummaryReport from './components/SalesSummaryReport';
import OutletChannelComparisonReport from './components/OutletChannelComparisonReport';
import DailyPurchaseReport from './components/DailyPurchaseReport';
import FoodCostReport from './components/FoodCostReport';
import OutletSummaryReport from './components/OutletSummaryReport';
import FactorySummaryReport from './components/FactorySummaryReport';
import FactoryRecycleReport from './components/FactoryRecycleReport';
import OutletWastageReport from './components/OutletWastageReport';
import FactoryReturnReport from './components/FactoryReturnReport';
import OpeningStockDetailReport from './components/OpeningStockDetailReport';
import ProductionDetailReport from './components/ProductionDetailReport';
import SalesReturnDetailReport from './components/SalesReturnDetailReport';
import SalesChallanDetailReport from './components/SalesChallanDetailReport';
import TransferInDetailReport from './components/TransferInDetailReport';
import PurchaseDetailReport from './components/PurchaseDetailReport';
import { TextInput, useMantineColorScheme } from '@mantine/core';
import React, { useState, useEffect } from 'react';
import {
  Store,
  Calendar,
  Sun,
  Moon,
  LayoutDashboard,
  ChevronRight
} from 'lucide-react';

import AICopilotTab from './components/AICopilotTab';
import ChannelMatrixReport from './components/ChannelMatrixReport';
import OperationalAuditReport from './components/OperationalAuditReport';
import ComplaintSummaryReport from './components/ComplaintSummaryReport';
import StockVarianceReport from './components/StockVarianceReport';
import DailySalesComparisonReport from './components/DailySalesComparisonReport';
import ProductSalesComparisonReport from './components/ProductSalesComparisonReport';
import WastageDetailReport from './components/WastageDetailReport';
import PurchaseReturnDetailReport from './components/PurchaseReturnDetailReport';
import TransferOutDetailReport from './components/TransferOutDetailReport';
import SalesDetailReport from './components/SalesDetailReport';
import ConsumptionDetailReport from './components/ConsumptionDetailReport';
import ReportMethodology from './report-methodology/ReportMethodology';


export default function App({ session, onLogout, onDirectory, onAdmin }) {
  const reportDirectory = session.reports.filter(report => report.id !== 'ai');
  const canUseMetadata = session.user.isSuperAdmin || reportDirectory.length > 0;
  // Theme state
  const [theme, setTheme] = useState('light');
  const { setColorScheme } = useMantineColorScheme();

  // Sync theme with document element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    setColorScheme(theme);
  }, [theme, setColorScheme]);

  // Active Tab: 'overview' | 'matrix' | 'audit' | 'complaints' | 'variance' | 'ai'
  const [selectedTab, setActiveTab] = useState('overview');
  const activeReport = reportDirectory.find(report => report.id === selectedTab);
  const activeTab = activeReport?.id ?? 'overview';
  const [exportError, setExportError] = useState('');
  useEffect(() => {
    if (selectedTab !== activeTab) setActiveTab(activeTab);
  }, [selectedTab, activeTab]);
  useEffect(() => {
    const showError = event => setExportError(event.detail);
    window.addEventListener(downloadFailed, showError);
    return () => window.removeEventListener(downloadFailed, showError);
  }, []);
  useEffect(() => { setExportError(''); }, [activeTab]);
  useReportSheetHeight(activeTab);
  const [reportSearch,setReportSearch] = useState('');

  // Filter States
  const [startDate, setStartDate] = useState('2026-10-01');
  const [endDate, setEndDate] = useState('2026-10-19');
  const [selectedLocation, setSelectedLocation] = useState('all');
  const [locations, setLocations] = useState([]);
  const [datePreset, setDatePreset] = useState('oct26');

  const [aiInitialPrompt, setAiInitialPrompt] = useState('');

  // Toggle Theme
  const toggleTheme = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
    document.documentElement.setAttribute('data-theme', newTheme);
  };

  // Fetch Locations on mount
  useEffect(() => {
    if (!canUseMetadata) { setLocations([]); return; }
    const controller = new AbortController();
    reportFetch('/api/locations', { signal: controller.signal })
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setLocations(data);
      })
      .catch(err => { if (err.name !== 'AbortError') console.error('Failed to fetch locations:', err); });
    return () => controller.abort();
  }, [canUseMetadata]);

  // Preset Handler
  const handlePreset = (preset) => {
    setDatePreset(preset);
    if (preset === 'oct26') {
      setStartDate('2026-10-01');
      setEndDate('2026-10-19');
    } else if (preset === 'last7') {
      setStartDate('2026-10-12');
      setEndDate('2026-10-19');
    } else if (preset === 'sep26') {
      setStartDate('2026-09-01');
      setEndDate('2026-09-30');
    } else if (preset === 'ytd') {
      setStartDate('2026-04-01');
      setEndDate('2026-10-19');
    }
  };

  return (
    <div className="app-container">
      {/* 1. Header */}
      <header className="app-header">
        <div className="brand-section">
          <img src="/bikaner-elite-logo.png" alt="Bikaner Elite Logo" className="brand-logo-img" />
          <div>
            <div className="brand-title">
              Bikaner Elite
              <span className="brand-tag">POS</span>
            </div>
            <div className="brand-subtitle">
              Multi-Outlet Operations • RanceLab FR8
            </div>
          </div>
        </div>

        <nav aria-label="Main navigation" className="overview-navigation"><button className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => { setActiveTab('overview'); onDirectory(); }}><LayoutDashboard size={14}/> Overview</button></nav>

        {/* Actions */}
        <div className="header-actions">
          {session.user.isSuperAdmin && <button className="tab-btn auth-header-button" onClick={onAdmin}>Manage users</button>}
          <button className="tab-btn auth-header-button" onClick={onLogout}>Sign out</button>
          <button className="btn-icon" onClick={toggleTheme} title="Toggle Theme">
            {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>
      </header>

      {/* 2. Global Filter Toolbar (AI) */}
      {activeTab === 'ai' && (
        <div className="filter-toolbar">
          {/* Date Presets */}
          <div className="filter-group">
            <span className="filter-label">Period:</span>
            <button
              className={`btn-preset ${datePreset === 'oct26' ? 'active' : ''}`}
              onClick={() => handlePreset('oct26')}
            >
              Oct 2026 (Live)
            </button>
            <button
              className={`btn-preset ${datePreset === 'last7' ? 'active' : ''}`}
              onClick={() => handlePreset('last7')}
            >
              Last 7 Days
            </button>
            <button
              className={`btn-preset ${datePreset === 'sep26' ? 'active' : ''}`}
              onClick={() => handlePreset('sep26')}
            >
              Sep 2026
            </button>
            <button
              className={`btn-preset ${datePreset === 'ytd' ? 'active' : ''}`}
              onClick={() => handlePreset('ytd')}
            >
              FY 2025-26
            </button>
          </div>

          {/* Custom Date Pickers */}
          <div className="filter-group">
            <Calendar size={16} style={{ color: 'var(--text-muted)' }} />
            <input
              type="date"
              className="custom-input"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setDatePreset('custom');
              }}
            />
            <span style={{ color: 'var(--text-muted)' }}>to</span>
            <input
              type="date"
              className="custom-input"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setDatePreset('custom');
              }}
            />
          </div>

          {/* Store / Outlet Selector */}
          <div className="filter-group">
            <Store size={16} style={{ color: 'var(--text-muted)' }} />
            <select
              className="custom-select"
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(e.target.value)}
            >
              <option value="all">All Outlets (Consolidated)</option>
              {locations.map(loc => (
                <option key={loc.LocationID} value={loc.LocationID}>
                  {loc.LocationName} ({loc.LocationCode})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* 3. Main Body */}
      <main className="main-content">
        {exportError && <p role="alert">{exportError}</p>}
        {activeReport && <div className="report-methodology-toolbar">
          <ReportMethodology key={activeReport.id} report={activeReport} />
        </div>}
        {activeTab === 'overview' && <section className="minimal-overview">
          <div className="minimal-overview-heading"><div><h1>Reports</h1><p>Sales, inventory and outlet operations</p></div>{reportDirectory.length > 0 && <TextInput size="sm" aria-label="Find a report" placeholder="Find a report…" value={reportSearch} onChange={e=>setReportSearch(e.currentTarget.value)}/>}</div>
          <div className="minimal-report-list">{reportDirectory.filter(r=>r.title.toLowerCase().includes(reportSearch.trim().toLowerCase())).map(r=><button key={r.id} className="minimal-report-link" onClick={()=>setActiveTab(r.id)}><span>{r.title}</span><ChevronRight size={15}/></button>)}</div>
          {reportDirectory.length === 0 && <p className="minimal-overview-empty">No reports have been assigned to you. Contact your super admin for access.</p>}
          {reportDirectory.length > 0 && !reportDirectory.some(r=>r.title.toLowerCase().includes(reportSearch.trim().toLowerCase()))&&<p className="minimal-overview-empty">No reports match your search.</p>}
        </section>}

        {/* Tab 4: AI Copilot */}
        {activeTab === 'ai' && (
          <AICopilotTab
            startDate={startDate}
            endDate={endDate}
            locationId={selectedLocation !== 'all' ? selectedLocation : null}
            locations={locations}
            initialPrompt={aiInitialPrompt}
            onClearInitialPrompt={() => setAiInitialPrompt('')}
          />
        )}

        {activeTab === 'sales-summary-yoy' && <SalesSummaryReport locations={locations}/>}
        {activeTab === 'outlet-channel-yoy' && <OutletChannelComparisonReport locations={locations}/>}
        {activeTab === 'monthly-purchase' && <DailyPurchaseReport locations={locations} monthly/>}
        {activeTab === 'daily-purchase' && <DailyPurchaseReport locations={locations}/>}
        {activeTab === 'food-cost' && <FoodCostReport locations={locations} />}
        {activeTab === 'outlet-summary' && <OutletSummaryReport locations={locations} />}
        {activeTab === 'factory-summary' && <FactorySummaryReport/>}
        {activeTab === 'factory-recycle' && <FactoryRecycleReport/>}
        {activeTab === 'outlet-wastage' && <OutletWastageReport locations={locations}/>}
        {activeTab === 'factory-returns' && <FactoryReturnReport locations={locations}/>}
        {activeTab === 'opening-stock' && <OpeningStockDetailReport locations={locations} />}
        {activeTab === 'production-detail' && <ProductionDetailReport locations={locations} />}
        {activeTab === 'consumption-detail' && <ConsumptionDetailReport locations={locations} />}

        {activeTab === 'sales-return' && <SalesReturnDetailReport locations={locations} />}
        {activeTab === 'sales-challan' && <SalesChallanDetailReport locations={locations} />}
        {activeTab === 'sales-detail' && <SalesDetailReport locations={locations} />}

        {activeTab === 'transfer-in' && <TransferInDetailReport locations={locations} />}
        {activeTab === 'transfer-out' && <TransferOutDetailReport locations={locations} />}

        {activeTab === 'purchase-detail' && <PurchaseDetailReport locations={locations} />}
        {activeTab === 'purchase-return' && <PurchaseReturnDetailReport locations={locations} />}

        {activeTab === 'wastage-detail' && <WastageDetailReport locations={locations} />}

        {activeTab === 'product-yoy' && <ProductSalesComparisonReport locations={locations} />}

        {activeTab === 'daily-yoy' && <DailySalesComparisonReport locations={locations} />}

        {/* Tab 5: Channel Matrix & Growth Report */}
        {activeTab === 'matrix' && (
          <ChannelMatrixReport locations={locations} />
        )}

        {/* Tab 6: Store Performance & Operational Audit Report */}
        {activeTab === 'audit' && (
          <OperationalAuditReport locations={locations} />
        )}

        {/* Tab 7: Customer Complaint Audit & Summary Report */}
        {activeTab === 'complaints' && (
          <ComplaintSummaryReport locations={locations} />
        )}

        {/* Tab 8: Store Stock Audit & Inventory Variance Report */}
        {activeTab === 'variance' && (
          <StockVarianceReport locations={locations} />
        )}

      </main>
    </div>
  );
}
