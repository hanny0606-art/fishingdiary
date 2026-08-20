import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import DateSlider from './components/DateSlider';
import DateNavigator from './components/DateNavigator';
import FishingIndexCard from './components/FishingIndexCard';
import PlanRiskMonitor from './components/PlanRiskMonitor';
import StationPicker from './components/StationPicker';
import TideCurrentChart from './components/TideCurrentChart';
import TripLogger from './components/TripLogger';
import WaterAmountGauge from './components/WaterAmountGauge';
import WeatherTimeline from './components/WeatherTimeline';
import WebLaunchTools from './components/WebLaunchTools';
import { STATIONS } from './data/stations';
import { fetchCurrentForecast, fetchFishingIndex, fetchMidForecast, fetchShortForecast, fetchTideForDate, fetchTideWindow } from './services/api';
import { calculateWaterAmount } from './utils/current';
import { addDays, isMidForecastDate, isPastDate, isShortForecastDate, isWeatherForecastDate, makeDateRange, toDateKey } from './utils/date';

const TIDE_STRENGTH_RADIUS = 8;

export default function App() {
  const dates = useMemo(() => makeDateRange(61, -30), []); // 오늘 기준 -30일~+30일
  const todayIndex = 30;
  const [station, setStation] = useState(STATIONS[0]);
  const [selectedDate, setSelectedDate] = useState(dates[todayIndex]);
  const [tideCache, setTideCache] = useState({});
  const [weatherCache, setWeatherCache] = useState({});
  const [midWeatherCache, setMidWeatherCache] = useState({});
  const [currentCache, setCurrentCache] = useState({});
  const [fishingCache, setFishingCache] = useState({});
  const [loading, setLoading] = useState({ tide: false, weather: false, current: false, fishing: false });
  const [errors, setErrors] = useState({});
  const [refreshing, setRefreshing] = useState(false);
  const tideInFlight = useRef(new Set());
  const weatherInFlight = useRef(new Set());
  const midWeatherInFlight = useRef(new Set());
  const currentInFlight = useRef(new Set());
  const fishingInFlight = useRef(new Set());

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = '피싱다이어리 | 물때·해상날씨·출조기록';
      const description = '전국 출조지의 물때, 해상날씨, 바람, 파고와 나의 출조기록을 한곳에서 확인하세요.';
      let meta = document.querySelector('meta[name="description"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute('name', 'description');
        document.head.appendChild(meta);
      }
      meta.setAttribute('content', description);
      if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.register('/service-worker.js').catch(() => {});
      }
    }
  }, []);

  const dateKey = toDateKey(selectedDate);
  const tideKey = `${station.code}:${dateKey}`;
  const weatherAllowed = isWeatherForecastDate(selectedDate);
  const pastDate = isPastDate(selectedDate);
  const shortWeather = isShortForecastDate(selectedDate);
  const midWeather = isMidForecastDate(selectedDate);
  const tides = tideCache[tideKey];
  const weatherRows = shortWeather
    ? weatherCache[station.code]?.[dateKey]
    : midWeatherCache[station.code]?.[dateKey];
  const currentRows = currentCache[tideKey];
  const fishingIndex = fishingCache[tideKey];
  const strengthDates = useMemo(() => Array.from(
    { length: TIDE_STRENGTH_RADIUS * 2 + 1 },
    (_, index) => addDays(selectedDate, index - TIDE_STRENGTH_RADIUS),
  ), [dateKey]);
  const tideWindow = useMemo(() => Object.fromEntries(strengthDates
    .map((date) => {
      const key = toDateKey(date);
      return [key, tideCache[`${station.code}:${key}`]];
    })
    .filter(([, value]) => Array.isArray(value))), [strengthDates, tideCache, station.code]);
  const waterAmount = useMemo(() => calculateWaterAmount(tideWindow, dateKey), [tideWindow, dateKey]);

  const loadTide = useCallback(async (targetStation, targetDate, force = false) => {
    const key = `${targetStation.code}:${toDateKey(targetDate)}`;
    if ((!force && tideCache[key]) || tideInFlight.current.has(key)) return;
    tideInFlight.current.add(key);
    setLoading((value) => ({ ...value, tide: true }));
    try {
      const data = await fetchTideForDate(targetStation.tideCode ?? targetStation.code, targetDate);
      setTideCache((cache) => ({ ...cache, [key]: data }));
      setErrors((value) => ({ ...value, tide: null }));
    } catch (error) {
      setErrors((value) => ({ ...value, tide: error.message }));
    } finally {
      tideInFlight.current.delete(key);
      setLoading((value) => ({ ...value, tide: false }));
    }
  }, [tideCache]);

  const loadWeather = useCallback(async (targetStation, force = false) => {
    const key = targetStation.code;
    if ((!force && weatherCache[key]) || weatherInFlight.current.has(key)) return;
    weatherInFlight.current.add(key);
    setLoading((value) => ({ ...value, weather: true }));
    try {
      const byDate = await fetchShortForecast(targetStation);
      setWeatherCache((cache) => ({ ...cache, [key]: byDate }));
      setErrors((value) => ({ ...value, weather: null }));
    } catch (error) {
      setErrors((value) => ({ ...value, weather: error.message }));
    } finally {
      weatherInFlight.current.delete(key);
      setLoading((value) => ({ ...value, weather: false }));
    }
  }, [weatherCache]);

  const loadMidWeather = useCallback(async (targetStation, force = false) => {
    const key = targetStation.code;
    if ((!force && midWeatherCache[key]) || midWeatherInFlight.current.has(key)) return;
    midWeatherInFlight.current.add(key);
    setLoading((value) => ({ ...value, weather: true }));
    try {
      const byDate = await fetchMidForecast(targetStation);
      setMidWeatherCache((cache) => ({ ...cache, [key]: byDate }));
      setErrors((value) => ({ ...value, weather: null }));
    } catch (error) {
      setErrors((value) => ({ ...value, weather: error.message }));
    } finally {
      midWeatherInFlight.current.delete(key);
      setLoading((value) => ({ ...value, weather: false }));
    }
  }, [midWeatherCache]);

  const loadCurrent = useCallback(async (targetStation, targetDate, force = false) => {
    if (!targetStation.currentCode) return;
    const key = `${targetStation.code}:${toDateKey(targetDate)}`;
    if ((!force && currentCache[key]) || currentInFlight.current.has(key)) return;
    currentInFlight.current.add(key);
    setLoading((value) => ({ ...value, current: true }));
    try {
      const data = await fetchCurrentForecast(targetStation, targetDate);
      setCurrentCache((cache) => ({ ...cache, [key]: data }));
      setErrors((value) => ({ ...value, current: null }));
    } catch (error) {
      setErrors((value) => ({ ...value, current: error.message }));
    } finally {
      currentInFlight.current.delete(key);
      setLoading((value) => ({ ...value, current: false }));
    }
  }, [currentCache]);

  const loadFishing = useCallback(async (targetStation, targetDate, force = false) => {
    const key = `${targetStation.code}:${toDateKey(targetDate)}`;
    if ((!force && Object.prototype.hasOwnProperty.call(fishingCache, key)) || fishingInFlight.current.has(key)) return;
    fishingInFlight.current.add(key);
    setLoading((value) => ({ ...value, fishing: true }));
    try {
      const data = await fetchFishingIndex(targetStation, targetDate, force);
      setFishingCache((cache) => ({ ...cache, [key]: data }));
      setErrors((value) => ({ ...value, fishing: null }));
    } catch (error) {
      setErrors((value) => ({ ...value, fishing: error.message }));
    } finally {
      fishingInFlight.current.delete(key);
      setLoading((value) => ({ ...value, fishing: false }));
    }
  }, [fishingCache]);

  useEffect(() => {
    const uncached = strengthDates.filter((date) => {
      const key = `${station.code}:${toDateKey(date)}`;
      return !tideCache[key] && !tideInFlight.current.has(key);
    });
    if (!uncached.length) return undefined;

    uncached.forEach((date) => tideInFlight.current.add(`${station.code}:${toDateKey(date)}`));
    setLoading((value) => ({ ...value, tide: true }));
    fetchTideWindow(station.tideCode ?? station.code, uncached)
      .then((windowCache) => {
        const keyed = Object.fromEntries(
          Object.entries(windowCache).map(([key, value]) => [`${station.code}:${key}`, value]),
        );
        setTideCache((cache) => ({ ...cache, ...keyed }));
      })
      .catch((error) => setErrors((value) => ({ ...value, tide: error.message })))
      .finally(() => {
        uncached.forEach((date) => tideInFlight.current.delete(`${station.code}:${toDateKey(date)}`));
        setLoading((value) => ({ ...value, tide: false }));
      });
    return undefined;
  }, [station.code, dateKey, tideCache]); // 겹치는 날짜는 메모리 캐시를 재사용합니다.

  useEffect(() => {
    loadTide(station, selectedDate);
    if (!pastDate) loadCurrent(station, selectedDate);
    if (!pastDate) loadFishing(station, selectedDate);
    if (shortWeather) loadWeather(station);
    if (midWeather) loadMidWeather(station);
  }, [station.code, dateKey, pastDate, shortWeather, midWeather]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    const jobs = [loadTide(station, selectedDate, true)];
    if (!pastDate) jobs.push(loadFishing(station, selectedDate, true));
    if (!pastDate && station.currentCode) jobs.push(loadCurrent(station, selectedDate, true));
    if (shortWeather) jobs.push(loadWeather(station, true));
    if (midWeather) jobs.push(loadMidWeather(station, true));
    await Promise.allSettled(jobs);
    setRefreshing(false);
  }, [loadTide, loadWeather, loadMidWeather, selectedDate, station, pastDate, shortWeather, midWeather]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#063A63" />
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Text style={styles.brand}>피싱다이어리</Text>
        </View>
        <StationPicker stations={STATIONS} selected={station} onSelect={setStation} />
      </View>
      {Platform.OS === 'web' ? <WebLaunchTools station={station} stations={STATIONS} onSelectStation={setStation} /> : null}
      {Platform.OS === 'web' ? <PlanRiskMonitor stations={STATIONS} /> : null}

      <ScrollView
        style={styles.screen}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#0866FF" />}
      >
        <View style={styles.stickyDateHeader} collapsable={false}>
          <DateSlider dates={dates} selectedDate={selectedDate} onSelect={setSelectedDate} />
          <View style={styles.stickyDateNavigator}>
            <DateNavigator dates={dates} selectedDate={selectedDate} onSelect={setSelectedDate} />
          </View>
        </View>
        <View style={styles.content}>
          <Text style={[styles.location, !station.tideReference && styles.locationStandalone]}>{station.name} 출조지 기준 · {station.region}</Text>
          {station.tideReference ? <Text style={styles.referenceNotice}>물때는 가장 가까운 {station.tideReference} 기준입니다. 날씨·바람은 {station.name} 좌표 기준입니다.</Text> : null}
          <TripLogger station={station} selectedDate={selectedDate} weatherRows={weatherRows} tides={tides} currentRows={currentRows} fishingIndex={fishingIndex} waterAmount={waterAmount?.percent} />

          <SectionCard title="물때표" subtitle={station.tideReference ? `해양조사원 조석예보 · ${station.tideReference} 기준` : '해양조사원 조석예보'} icon="≋">
            {loading.tide && !tides ? <Loading label="조석 정보를 불러오는 중" /> : null}
            {errors.tide && !tides ? <ErrorState message={errors.tide} onRetry={() => loadTide(station, selectedDate, true)} /> : null}
            {tides?.length === 0 ? <Empty label="등록된 조석 정보가 없습니다." /> : null}
            <WaterAmountGauge selectedDate={selectedDate} measuredPercent={waterAmount?.percent} />
            <TideCurrentChart key={dateKey} tides={tides} selectedDate={selectedDate} currentRows={currentRows} dailyPercent={waterAmount?.percent} />
            {tides?.map((tide, index) => (
              <View key={`${tide.type}-${tide.time}-${index}`} style={[styles.dataRow, index > 0 && styles.dataRowBorder]}>
                <View style={[styles.tideIcon, tide.type === '간조' && styles.lowTideIcon]}>
                  <Text style={[styles.tideArrow, tide.type === '간조' && styles.lowTideText]}>{tide.type === '만조' ? '↑' : '↓'}</Text>
                </View>
                <View style={styles.rowMain}>
                  <Text style={styles.rowLabel}>{tide.type}</Text>
                  <Text style={styles.rowHint}>{tide.type === '만조' ? '물이 가장 높은 시각' : '물이 가장 낮은 시각'}</Text>
                </View>
                <Text style={styles.time}>{tide.time}</Text>
                <Text style={styles.level}>{tide.level}<Text style={styles.unit}> cm</Text></Text>
              </View>
            ))}
          </SectionCard>

          <SectionCard title="날씨 · 바람" subtitle={pastDate ? '과거 예보 미제공' : midWeather ? '기상청 중기예보 · 해상 날씨와 파고' : '기상청 단기예보'} icon="☁">
            {!weatherAllowed ? (
              <View style={styles.notice}>
                <Text style={styles.noticeIcon}>ⓘ</Text>
                <Text style={styles.noticeText}>{pastDate ? '과거 날짜는 기상 예보 제공 대상이 아니므로 물때 정보만 제공합니다' : '기상청 중기예보 기간을 초과하여 물때 정보만 제공합니다'}</Text>
              </View>
            ) : loading.weather && !weatherRows ? (
              <Loading label={midWeather ? '중기예보를 불러오는 중' : '날씨 정보를 불러오는 중'} />
            ) : errors.weather && !weatherRows ? (
              <ErrorState message={errors.weather} onRetry={() => (midWeather ? loadMidWeather(station, true) : loadWeather(station, true))} />
            ) : !weatherRows?.length ? (
              <Empty label={`선택한 날짜의 ${midWeather ? '중기' : '단기'}예보가 아직 없습니다.`} />
            ) : <WeatherTimeline rows={weatherRows} fishingIndex={fishingIndex} />}
          </SectionCard>

          <SectionCard title="바다낚시지수" subtitle="국립해양조사원 · 가장 가까운 선상 포인트" icon="⌁">
            {pastDate ? (
              <View style={styles.notice}>
                <Text style={styles.noticeIcon}>ⓘ</Text>
                <Text style={styles.noticeText}>바다낚시지수 API는 과거 날짜 자료를 제공하지 않습니다</Text>
              </View>
            ) : loading.fishing && fishingIndex === undefined ? (
              <Loading label="바다낚시지수를 불러오는 중" />
            ) : errors.fishing && fishingIndex === undefined ? (
              <ErrorState message={errors.fishing} onRetry={() => loadFishing(station, selectedDate, true)} />
            ) : !fishingIndex ? (
              <Empty label="선택한 날짜의 바다낚시지수가 아직 없습니다." />
            ) : <FishingIndexCard data={fishingIndex} />}
          </SectionCard>

          <Text style={styles.footnote}>화면을 아래로 당기면 최신 정보로 갱신됩니다.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SectionCard({ title, subtitle, icon, children }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.cardIcon}><Text style={styles.cardIconText}>{icon}</Text></View>
        <View><Text style={styles.cardTitle}>{title}</Text><Text style={styles.cardSubtitle}>{subtitle}</Text></View>
      </View>
      <View style={styles.divider} />
      {children}
    </View>
  );
}

function Loading({ label }) {
  return <View style={styles.state}><ActivityIndicator color="#0866FF" /><Text style={styles.stateText}>{label}</Text></View>;
}

function Empty({ label }) {
  return <View style={styles.state}><Text style={styles.stateText}>{label}</Text></View>;
}

function ErrorState({ message, onRetry }) {
  return <View style={styles.state}><Text style={styles.errorText}>{message}</Text><Pressable style={styles.retry} onPress={onRetry}><Text style={styles.retryText}>다시 시도</Text></Pressable></View>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0B2239' },
  screen: { flex: 1, backgroundColor: '#F1F3F5' },
  stickyDateHeader: { backgroundColor: '#F8F9FA', borderBottomWidth: 1, borderBottomColor: '#DDE3E7' },
  stickyDateNavigator: { paddingHorizontal: 12 },
  header: { backgroundColor: '#0B2239', paddingTop: 4, paddingBottom: 3, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  brandRow: { flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: 16, paddingTop: 5 },
  brand: { color: '#FFFFFF', fontSize: 18, fontWeight: '900', letterSpacing: -0.5 },
  content: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 36, width: '100%', maxWidth: 920, alignSelf: 'center' },
  location: { color: '#52616B', fontSize: 11, fontWeight: '700', textAlign: 'center', marginBottom: 5 },
  locationStandalone: { marginBottom: 16 },
  referenceNotice: { color: '#61717B', fontSize: 10, lineHeight: 15, textAlign: 'center', marginHorizontal: 14, marginBottom: 18 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 15, marginBottom: 11, borderWidth: 1, borderColor: '#E1E6E9', shadowColor: '#0B2239', shadowOpacity: 0.035, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  cardIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#E8F1F3', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  cardIconText: { color: '#0E6478', fontSize: 20, fontWeight: '800' },
  cardTitle: { color: '#132B3A', fontSize: 17, fontWeight: '900', letterSpacing: -0.2 },
  cardSubtitle: { color: '#7B8991', fontSize: 10, marginTop: 3 },
  divider: { height: 1, backgroundColor: '#E8ECEF', marginTop: 12 },
  dataRow: { flexDirection: 'row', alignItems: 'center', minHeight: 68 },
  dataRowBorder: { borderTopWidth: 1, borderTopColor: '#F0F3F5' },
  tideIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8F2FF' },
  lowTideIcon: { backgroundColor: '#E9F8F5' },
  tideArrow: { color: '#0866FF', fontSize: 18, fontWeight: '900' },
  lowTideText: { color: '#169C82' },
  rowMain: { flex: 1, marginLeft: 10 },
  rowLabel: { color: '#24323C', fontSize: 15, fontWeight: '800' },
  rowHint: { color: '#96A0A8', fontSize: 10, marginTop: 2 },
  time: { color: '#172732', fontSize: 17, fontWeight: '900', marginRight: 14 },
  level: { color: '#53616B', width: 66, textAlign: 'right', fontSize: 15, fontWeight: '800' },
  unit: { color: '#98A2AA', fontSize: 11, fontWeight: '600' },
  notice: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FBF6EA', borderRadius: 10, padding: 15, marginTop: 16, borderWidth: 1, borderColor: '#EFE3C7' },
  noticeIcon: { color: '#C17C00', fontSize: 19, marginRight: 10 },
  noticeText: { flex: 1, color: '#8A5B00', fontSize: 13, fontWeight: '700', lineHeight: 19 },
  state: { minHeight: 100, alignItems: 'center', justifyContent: 'center', gap: 10 },
  stateText: { color: '#74818A', fontSize: 13 },
  errorText: { color: '#D83C3C', fontSize: 13, textAlign: 'center' },
  retry: { backgroundColor: '#EAF3FF', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  retryText: { color: '#0866FF', fontSize: 12, fontWeight: '800' },
  footnote: { color: '#96A0A8', textAlign: 'center', fontSize: 11, marginTop: 2 },
});
