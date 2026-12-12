//! Lecture tolérante des éléments. Claude écrit la maquette à la main : un nombre en texte (« 12 », « 40px »), un booléen en texte ou un fond
//! de texte en un mot ne doivent pas rendre toute la maquette illisible.

use serde::{Deserialize, Deserializer};
use serde_json::Value;

use super::element::TextBg;

fn number(v: &Value) -> Option<f32> {
    match v {
        Value::Number(n) => n.as_f64().map(|x| x as f32),
        Value::String(s) => s.trim().trim_end_matches('%').trim_end_matches("px").trim().replace(',', ".").parse().ok(),
        _ => None,
    }
    .filter(|x: &f32| x.is_finite())
}

pub fn num<'de, D: Deserializer<'de>>(d: D) -> Result<Option<f32>, D::Error> {
    Ok(number(&Value::deserialize(d)?))
}

pub fn num0<'de, D: Deserializer<'de>>(d: D) -> Result<f32, D::Error> {
    Ok(number(&Value::deserialize(d)?).unwrap_or(0.0))
}

pub fn flag<'de, D: Deserializer<'de>>(d: D) -> Result<bool, D::Error> {
    Ok(match Value::deserialize(d)? {
        Value::Bool(b) => b,
        Value::Number(n) => n.as_f64().is_some_and(|x| x != 0.0),
        Value::String(s) => matches!(s.trim().to_lowercase().as_str(), "true" | "oui" | "yes" | "1"),
        _ => false,
    })
}

fn text_of(v: Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s),
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    }
}

pub fn string<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(text_of(Value::deserialize(d)?).unwrap_or_default())
}

pub fn opt_string<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    Ok(text_of(Value::deserialize(d)?))
}

pub fn pair<'de, D: Deserializer<'de>>(d: D) -> Result<Option<[f32; 2]>, D::Error> {
    Ok(match Value::deserialize(d)? {
        Value::Array(a) if a.len() == 2 => number(&a[0]).zip(number(&a[1])).map(|(x, y)| [x, y]),
        _ => None,
    })
}

pub fn text_bg<'de, D: Deserializer<'de>>(d: D) -> Result<Option<TextBg>, D::Error> {
    Ok(match Value::deserialize(d)? {
        Value::String(style) => Some(TextBg { style, color: None }),
        Value::Object(o) => Some(TextBg {
            style: o.get("style").cloned().and_then(text_of).unwrap_or_default(),
            color: o.get("color").cloned().and_then(text_of),
        }),
        _ => None,
    })
}

