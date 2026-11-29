use anyhow::{anyhow, Context, Result};
use chrono::{DateTime, Datelike, Days, NaiveDate, NaiveTime, TimeZone, Utc};
use chrono_tz::Tz;

use super::config::Slot;

pub fn parse_tz(name: &str) -> Result<Tz> {
    name.parse::<Tz>()
        .map_err(|e| anyhow!("Fuseau horaire inconnu « {name} » : {e}"))
}

pub fn parse_hhmm(s: &str) -> Result<NaiveTime> {
    NaiveTime::parse_from_str(s.trim(), "%H:%M")
        .with_context(|| format!("Heure invalide « {s} » (format attendu HH:MM)"))
}

/// Créneaux de publication strictement après `from` et jusqu'à `until` inclus, triés.
pub fn slot_instants(
    tz: Tz,
    slots: &[Slot],
    from: DateTime<Utc>,
    until: DateTime<Utc>,
) -> Result<Vec<DateTime<Utc>>> {
    let parsed: Vec<(&[u32], NaiveTime)> = slots
        .iter()
        .map(|s| Ok((s.days.as_slice(), parse_hhmm(&s.time)?)))
        .collect::<Result<_>>()?;
    let mut out = Vec::new();
    let mut date = from.with_timezone(&tz).date_naive();
    let last = until.with_timezone(&tz).date_naive();
    while date <= last {
        let weekday = date.weekday().number_from_monday();
        for (days, time) in &parsed {
            if !days.contains(&weekday) {
                continue;
            }
            if let Some(local) = tz.from_local_datetime(&date.and_time(*time)).earliest() {
                let instant = local.with_timezone(&Utc);
                if instant > from && instant <= until {
                    out.push(instant);
                }
            }
        }
        date = date + Days::new(1);
    }
    out.sort();
    out.dedup();
    Ok(out)
}

pub fn local_weekday(tz: Tz, t: DateTime<Utc>) -> u32 {
    t.with_timezone(&tz).weekday().number_from_monday()
}

pub fn local_date(tz: Tz, t: DateTime<Utc>) -> NaiveDate {
    t.with_timezone(&tz).date_naive()
}

/// Début (00:00 locale) d'une date, en UTC.
pub fn start_of_local_day(tz: Tz, date: NaiveDate) -> DateTime<Utc> {
    tz.from_local_datetime(&date.and_time(NaiveTime::MIN))
        .earliest()
        .map(|d| d.with_timezone(&Utc))
        .unwrap_or_else(|| Utc.from_utc_datetime(&date.and_time(NaiveTime::MIN)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn slot(days: &[u32], time: &str) -> Slot {
        Slot { days: days.to_vec(), time: time.to_string() }
    }

    #[test]
    fn daily_slots_in_paris_time() {
        let tz = parse_tz("Europe/Paris").unwrap();
        let from = Utc.with_ymd_and_hms(2026, 11, 28, 12, 0, 0).unwrap();
        let until = Utc.with_ymd_and_hms(2026, 12, 1, 23, 0, 0).unwrap();
        let slots = slot_instants(tz, &[slot(&[1, 2, 3, 4, 5, 6, 7], "18:30")], from, until).unwrap();
        // 18:30 à Paris en hiver = 17:30 UTC : 28, 29, 30 nov., 1er déc.
        assert_eq!(slots.len(), 4);
        assert_eq!(slots[0], Utc.with_ymd_and_hms(2026, 11, 28, 17, 30, 0).unwrap());
    }

    #[test]
    fn weekday_filter() {
        let tz = parse_tz("Europe/Paris").unwrap();
        let from = Utc.with_ymd_and_hms(2026, 11, 23, 0, 0, 0).unwrap();
        let until = Utc.with_ymd_and_hms(2026, 12, 6, 23, 0, 0).unwrap();
        let sundays = slot_instants(tz, &[slot(&[7], "11:00")], from, until).unwrap();
        assert_eq!(sundays.len(), 2);
        assert!(sundays.iter().all(|t| local_weekday(tz, *t) == 7));
    }
}
