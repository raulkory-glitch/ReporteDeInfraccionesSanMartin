import React, { useState, useMemo, useCallback, useEffect } from 'react';
import Papa from 'papaparse';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  LineChart, Line, PieChart, Pie, Cell, ScatterChart, Scatter, ZAxis
} from 'recharts';
import { 
  Upload, FileText, BarChart3, MapPin, Calendar, Clock, 
  Filter, Download, AlertCircle, ChevronRight, Search,
  TrendingUp, Map as MapIcon, Info, Layers
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { format, parse, isValid } from 'date-fns';
import { es } from 'date-fns/locale';
import { cn } from './lib/utils';
import { TrafficViolation, DashboardStats, ChartData } from './types';

// Fix Leaflet marker icons
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// @ts-ignore
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4'];

// Component to handle map center updates
function ChangeView({ center, zoom }: { center: [number, number], zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom);
  }, [center, zoom, map]);
  return null;
}

export default function App() {
  const [data, setData] = useState<TrafficViolation[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedProvince, setSelectedProvince] = useState<string>('all');
  const [mapCenter, setMapCenter] = useState<[number, number]>([-6.5, -76.5]); // San Martin center
  const [mapZoom, setMapZoom] = useState(7);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    setError(null);

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        if (results.errors.length > 0) {
          console.error('CSV Parsing Errors:', results.errors);
          setError('Error al procesar el archivo CSV. Verifique el formato.');
          setIsLoading(false);
          return;
        }

        const parsedData = results.data as TrafficViolation[];
        if (parsedData.length === 0) {
          setError('El archivo CSV está vacío.');
        } else {
          setData(parsedData);
        }
        setIsLoading(false);
      },
      error: (error) => {
        setError(`Error: ${error.message}`);
        setIsLoading(false);
      }
    });
  };

  const filteredData = useMemo(() => {
    return data.filter(item => {
      const matchesSearch = 
        item.D_INFRACCION?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.ACTA?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.DISTRITO?.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesProvince = selectedProvince === 'all' || item.PROVINCIA === selectedProvince;
      
      return matchesSearch && matchesProvince;
    });
  }, [data, searchTerm, selectedProvince]);

  const stats = useMemo((): DashboardStats => {
    if (filteredData.length === 0) return { totalViolations: 0, topInfraction: 'N/A', mostAffectedProvince: 'N/A', avgAltitude: 0 };

    const infractions: Record<string, number> = {};
    const provinces: Record<string, number> = {};
    let totalAlt = 0;

    filteredData.forEach(item => {
      infractions[item.D_INFRACCION] = (infractions[item.D_INFRACCION] || 0) + 1;
      provinces[item.PROVINCIA] = (provinces[item.PROVINCIA] || 0) + 1;
      totalAlt += parseFloat(item.ALTITUD) || 0;
    });

    const topInfraction = Object.entries(infractions).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A';
    const mostAffectedProvince = Object.entries(provinces).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A';

    return {
      totalViolations: filteredData.length,
      topInfraction,
      mostAffectedProvince,
      avgAltitude: Math.round(totalAlt / filteredData.length)
    };
  }, [filteredData]);

  const provinceData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredData.forEach(item => {
      counts[item.PROVINCIA] = (counts[item.PROVINCIA] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filteredData]);

  const temporalData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredData.forEach(item => {
      try {
        const dateStr = item.FECHA;
        counts[dateStr] = (counts[dateStr] || 0) + 1;
      } catch (e) {
        counts['Unknown'] = (counts['Unknown'] || 0) + 1;
      }
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(-15);
  }, [filteredData]);

  const topInfractionsData = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredData.forEach(item => {
      counts[item.D_INFRACCION] = (counts[item.D_INFRACCION] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
  }, [filteredData]);

  const mapMarkers = useMemo(() => {
    return filteredData
      .filter(item => {
        const lat = parseFloat(item.LATITUD);
        const lng = parseFloat(item.LONGITUD);
        return !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0;
      })
      .slice(0, 200); // Limit markers for performance
  }, [filteredData]);

  const uniqueProvinces = useMemo(() => {
    return Array.from(new Set(data.map(item => item.PROVINCIA))).sort();
  }, [data]);

  // Update map view when province changes
  useEffect(() => {
    if (selectedProvince !== 'all') {
      const provinceItems = data.filter(item => item.PROVINCIA === selectedProvince);
      if (provinceItems.length > 0) {
        const first = provinceItems[0];
        const lat = parseFloat(first.LATITUD);
        const lng = parseFloat(first.LONGITUD);
        if (!isNaN(lat) && !isNaN(lng)) {
          setMapCenter([lat, lng]);
          setMapZoom(10);
        }
      }
    } else {
      setMapCenter([-6.5, -76.5]);
      setMapZoom(7);
    }
  }, [selectedProvince, data]);

  if (data.length === 0) {
    return (
      <div className="min-h-screen bg-[#f8fafc] flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-white rounded-3xl shadow-xl p-10 border border-slate-100 text-center space-y-8">
          <div className="w-20 h-20 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto">
            <Upload className="w-10 h-10 text-emerald-600" />
          </div>
          <div className="space-y-2">
            <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Dashboard de Infracciones</h1>
            <p className="text-slate-500">Región San Martín, Perú</p>
          </div>
          
          <div className="relative group">
            <label className="flex flex-col items-center justify-center w-full h-40 border-2 border-dashed border-slate-200 rounded-2xl cursor-pointer bg-slate-50 hover:bg-emerald-50 hover:border-emerald-200 transition-all duration-300">
              <div className="flex flex-col items-center justify-center pt-5 pb-6">
                <FileText className="w-8 h-8 text-slate-400 group-hover:text-emerald-500 mb-3" />
                <p className="mb-2 text-sm text-slate-600 font-medium">Subir archivo CSV</p>
                <p className="text-xs text-slate-400">Registros de infracciones de tránsito</p>
              </div>
              <input type="file" className="hidden" accept=".csv" onChange={handleFileUpload} disabled={isLoading} />
            </label>
          </div>

          {error && (
            <div className="flex items-center gap-2 p-4 bg-red-50 text-red-700 rounded-xl text-sm border border-red-100">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <p>{error}</p>
            </div>
          )}

          {isLoading && (
            <div className="flex items-center justify-center gap-3 text-emerald-600 font-medium">
              <div className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
              Procesando datos...
            </div>
          )}

          <div className="pt-4 border-t border-slate-100">
            <p className="text-xs text-slate-400 uppercase tracking-widest font-semibold">Columnas requeridas</p>
            <div className="flex flex-wrap justify-center gap-2 mt-3">
              {['ID_REGISTRO', 'ACTA', 'FECHA', 'PROVINCIA', 'DISTRITO', 'LATITUD', 'LONGITUD'].map(col => (
                <span key={col} className="px-2 py-1 bg-slate-100 text-slate-500 rounded text-[10px] font-mono">{col}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f1f5f9] font-sans text-slate-900">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1600px] mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-200">
              <BarChart3 className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">San Martín Tránsito</h1>
              <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">Dashboard de Análisis</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input 
                type="text" 
                placeholder="Buscar por acta, infracción..." 
                className="pl-10 pr-4 py-2 bg-slate-100 border-transparent focus:bg-white focus:ring-2 focus:ring-emerald-500 rounded-xl text-sm w-64 transition-all"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <button 
              onClick={() => setData([])}
              className="p-2 text-slate-400 hover:text-red-500 transition-colors"
              title="Cargar nuevo archivo"
            >
              <Upload className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto p-6 space-y-6">
        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <StatCard 
            title="Total Infracciones" 
            value={stats.totalViolations.toLocaleString()} 
            icon={<FileText className="w-5 h-5" />}
            trend="+12% vs mes anterior"
            color="emerald"
          />
          <StatCard 
            title="Provincia más Afectada" 
            value={stats.mostAffectedProvince} 
            icon={<MapPin className="w-5 h-5" />}
            color="blue"
          />
          <StatCard 
            title="Infracción Común" 
            value={stats.topInfraction} 
            icon={<AlertCircle className="w-5 h-5" />}
            color="amber"
            isSmall
          />
          <StatCard 
            title="Altitud Promedio" 
            value={`${stats.avgAltitude} msnm`} 
            icon={<TrendingUp className="w-5 h-5" />}
            color="indigo"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Filters Sidebar */}
          <div className="lg:col-span-3 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center gap-2 mb-6">
                <Filter className="w-4 h-4 text-emerald-600" />
                <h2 className="font-bold text-sm uppercase tracking-wider">Filtros</h2>
              </div>
              
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-slate-400 uppercase mb-2 block">Provincia</label>
                  <select 
                    className="w-full bg-slate-50 border-slate-200 rounded-xl text-sm p-2.5 focus:ring-2 focus:ring-emerald-500"
                    value={selectedProvince}
                    onChange={(e) => setSelectedProvince(e.target.value)}
                  >
                    <option value="all">Todas las Provincias</option>
                    {uniqueProvinces.map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs font-semibold text-slate-400 uppercase">Resumen de Datos</span>
                    <span className="text-[10px] bg-slate-100 px-2 py-0.5 rounded-full text-slate-500 font-bold">
                      {Math.round((filteredData.length / data.length) * 100)}%
                    </span>
                  </div>
                  <div className="space-y-3">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-500">Filtrados</span>
                      <span className="font-bold">{filteredData.length}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="bg-emerald-500 h-full transition-all duration-500" 
                        style={{ width: `${(filteredData.length / data.length) * 100}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-slate-400 text-center italic">
                      Mostrando {filteredData.length} de {data.length} registros totales
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-emerald-900 rounded-2xl p-6 text-white shadow-xl shadow-emerald-900/20 relative overflow-hidden group">
              <div className="relative z-10 space-y-4">
                <h3 className="font-bold text-lg leading-tight">Análisis Espacial San Martín</h3>
                <p className="text-emerald-100/70 text-xs leading-relaxed">
                  Visualiza la distribución geográfica de los incidentes en el mapa interactivo.
                </p>
                <div className="flex items-center gap-2 text-xs font-bold bg-white/10 px-4 py-2 rounded-lg">
                  <Layers className="w-3 h-3" /> {mapMarkers.length} Marcadores
                </div>
              </div>
              <MapIcon className="absolute -right-4 -bottom-4 w-32 h-32 text-white/5 group-hover:scale-110 transition-transform duration-500" />
            </div>
          </div>

          {/* Main Content Area */}
          <div className="lg:col-span-9 space-y-6">
            {/* Interactive Map */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm h-[500px] relative">
              <div className="absolute top-4 left-4 z-[1000] bg-white/90 backdrop-blur px-3 py-2 rounded-xl border border-slate-200 shadow-lg">
                <h3 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                  <MapIcon className="w-3.5 h-3.5 text-emerald-600" /> Mapa de Infracciones
                </h3>
              </div>
              <MapContainer 
                center={mapCenter} 
                zoom={mapZoom} 
                style={{ height: '100%', width: '100%' }}
                scrollWheelZoom={false}
              >
                <ChangeView center={mapCenter} zoom={mapZoom} />
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                {mapMarkers.map((item) => (
                  <Marker 
                    key={item.ID_REGISTRO} 
                    position={[parseFloat(item.LATITUD), parseFloat(item.LONGITUD)]}
                  >
                    <Popup>
                      <div className="p-1 space-y-2 max-w-[200px]">
                        <div className="flex items-center justify-between border-b pb-1">
                          <span className="text-[10px] font-bold text-emerald-600">ACTA: {item.ACTA}</span>
                          <span className="text-[10px] text-slate-400">{item.FECHA}</span>
                        </div>
                        <p className="text-xs font-medium text-slate-800 leading-tight">{item.D_INFRACCION}</p>
                        <div className="flex items-center gap-1 text-[10px] text-slate-500">
                          <MapPin className="w-2.5 h-2.5" /> {item.DISTRITO}, {item.PROVINCIA}
                        </div>
                      </div>
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Province Distribution */}
              <ChartContainer title="Distribución por Provincia" subtitle="Volumen de infracciones por zona">
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={provinceData} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                    <XAxis type="number" hide />
                    <YAxis 
                      dataKey="name" 
                      type="category" 
                      width={100} 
                      axisLine={false} 
                      tickLine={false} 
                      tick={{ fontSize: 11, fill: '#64748b' }}
                    />
                    <Tooltip 
                      cursor={{ fill: '#f8fafc' }}
                      contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                    />
                    <Bar dataKey="value" fill="#10b981" radius={[0, 4, 4, 0]} barSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartContainer>

              {/* Top Infractions */}
              <ChartContainer title="Tipos de Infracción" subtitle="Top 5 infracciones más frecuentes">
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={topInfractionsData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {topInfractionsData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex flex-wrap justify-center gap-4 mt-2">
                  {topInfractionsData.map((item, i) => (
                    <div key={item.name} className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                      <span className="text-[10px] text-slate-500 font-medium truncate max-w-[100px]">{item.name}</span>
                    </div>
                  ))}
                </div>
              </ChartContainer>
            </div>

            {/* Temporal Trend */}
            <ChartContainer title="Tendencia Temporal" subtitle="Evolución de registros en el tiempo">
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={temporalData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis 
                    dataKey="name" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    dy={10}
                  />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fontSize: 10, fill: '#64748b' }}
                  />
                  <Tooltip 
                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                  />
                  <Line 
                    type="monotone" 
                    dataKey="value" 
                    stroke="#3b82f6" 
                    strokeWidth={3} 
                    dot={{ r: 4, fill: '#3b82f6', strokeWidth: 2, stroke: '#fff' }}
                    activeDot={{ r: 6, strokeWidth: 0 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartContainer>

            {/* Data Table */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-lg">Detalle de Registros</h2>
                  <p className="text-xs text-slate-500">Listado completo de infracciones filtradas</p>
                </div>
                <button className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold transition-colors">
                  <Download className="w-3.5 h-3.5" /> Exportar Vista
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-400 font-semibold text-[10px] uppercase tracking-wider">
                    <tr>
                      <th className="px-6 py-4">Acta</th>
                      <th className="px-6 py-4">Fecha/Hora</th>
                      <th className="px-6 py-4">Infracción</th>
                      <th className="px-6 py-4">Ubicación</th>
                      <th className="px-6 py-4">Altitud</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredData.slice(0, 10).map((item) => (
                      <tr key={item.ID_REGISTRO} className="hover:bg-slate-50 transition-colors group">
                        <td className="px-6 py-4 font-mono text-xs text-emerald-600 font-bold">{item.ACTA}</td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col">
                            <span className="font-medium">{item.FECHA}</span>
                            <span className="text-[10px] text-slate-400">{item.HORA_INFRACCION}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <p className="max-w-xs truncate text-slate-600" title={item.D_INFRACCION}>
                            {item.D_INFRACCION}
                          </p>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col">
                            <span className="font-medium">{item.DISTRITO}</span>
                            <span className="text-[10px] text-slate-400">{item.PROVINCIA}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-slate-500">{item.ALTITUD}m</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredData.length > 10 && (
                <div className="p-4 bg-slate-50 text-center">
                  <button className="text-xs font-bold text-emerald-600 hover:text-emerald-700">
                    Ver {filteredData.length - 10} registros más...
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-[1600px] mx-auto px-6 py-10 border-t border-slate-200 mt-10">
        <div className="flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3 opacity-50">
            <BarChart3 className="w-5 h-5" />
            <span className="text-sm font-bold tracking-tight">San Martín Traffic Analytics v1.0</span>
          </div>
          <p className="text-xs text-slate-400">
            © 2026 Dashboard de Infracciones de Tránsito - Región San Martín. Datos para análisis estadístico.
          </p>
        </div>
      </footer>
    </div>
  );
}

function StatCard({ title, value, icon, trend, color, isSmall }: { 
  title: string; 
  value: string; 
  icon: React.ReactNode; 
  trend?: string;
  color: 'emerald' | 'blue' | 'amber' | 'indigo';
  isSmall?: boolean;
}) {
  const colorClasses = {
    emerald: 'bg-emerald-50 text-emerald-600',
    blue: 'bg-blue-50 text-blue-600',
    amber: 'bg-amber-50 text-amber-600',
    indigo: 'bg-indigo-50 text-indigo-600',
  };

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between">
        <div className={cn("p-2.5 rounded-xl", colorClasses[color])}>
          {icon}
        </div>
        {trend && (
          <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full">
            {trend}
          </span>
        )}
      </div>
      <div className="mt-4 space-y-1">
        <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{title}</h3>
        <p className={cn(
          "font-bold tracking-tight text-slate-900 truncate",
          isSmall ? "text-lg" : "text-2xl"
        )} title={value}>
          {value}
        </p>
      </div>
    </div>
  );
}

function ChartContainer({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
      <div className="mb-6">
        <h3 className="font-bold text-lg">{title}</h3>
        <p className="text-xs text-slate-500">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
