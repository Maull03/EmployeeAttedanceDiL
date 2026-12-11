import React from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';

export type IconName =
  | 'grid'
  | 'users'
  | 'calendar'
  | 'activity'
  | 'sliders'
  | 'shield'
  | 'camera'
  | 'scan'
  | 'check'
  | 'x'
  | 'alert'
  | 'plus'
  | 'search'
  | 'chevronRight'
  | 'chevronLeft'
  | 'arrowLeft'
  | 'download'
  | 'trash'
  | 'refresh'
  | 'clock';

interface IconProps {
  name: IconName;
  size?: number;
  color?: ColorValue;
}

/** Crisp geometric hairline icons built with core RN primitives (zero emoji dependency). */
export function Icon({ name, size = 20, color = '#17212B' }: IconProps) {
  const stroke = Math.max(1.6, size * 0.09);

  switch (name) {
    case 'grid': {
      const cell = size * 0.34;
      const gap = size * 0.14;
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View style={{ flexDirection: 'row', gap }}>
            <View style={{ width: cell, height: cell, borderWidth: stroke, borderColor: color, borderRadius: 2 }} />
            <View style={{ width: cell, height: cell, borderWidth: stroke, borderColor: color, borderRadius: 2 }} />
          </View>
          <View style={{ flexDirection: 'row', gap, marginTop: gap }}>
            <View style={{ width: cell, height: cell, borderWidth: stroke, borderColor: color, borderRadius: 2 }} />
            <View style={{ width: cell, height: cell, borderWidth: stroke, borderColor: color, borderRadius: 2 }} />
          </View>
        </View>
      );
    }

    case 'users': {
      const head = size * 0.34;
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View
            style={{
              width: head,
              height: head,
              borderRadius: head / 2,
              borderWidth: stroke,
              borderColor: color,
              marginBottom: size * 0.08,
            }}
          />
          <View
            style={{
              width: size * 0.68,
              height: size * 0.32,
              borderTopLeftRadius: size * 0.34,
              borderTopRightRadius: size * 0.34,
              borderWidth: stroke,
              borderBottomWidth: 0,
              borderColor: color,
            }}
          />
        </View>
      );
    }

    case 'calendar': {
      const w = size * 0.8;
      const h = size * 0.74;
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View style={{ flexDirection: 'row', gap: size * 0.32, marginBottom: -stroke / 2 }}>
            <View style={{ width: stroke, height: size * 0.14, backgroundColor: color, borderRadius: 1 }} />
            <View style={{ width: stroke, height: size * 0.14, backgroundColor: color, borderRadius: 1 }} />
          </View>
          <View style={{ width: w, height: h, borderWidth: stroke, borderColor: color, borderRadius: 3 }}>
            <View style={{ height: stroke, backgroundColor: color, marginTop: h * 0.3 }} />
          </View>
        </View>
      );
    }

    case 'activity': {
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View
            style={{
              width: size * 0.84,
              height: size * 0.76,
              borderBottomWidth: stroke,
              borderLeftWidth: stroke,
              borderColor: color,
              flexDirection: 'row',
              alignItems: 'flex-end',
              justifyContent: 'space-evenly',
              paddingHorizontal: size * 0.08,
              paddingBottom: size * 0.08,
            }}
          >
            <View style={{ width: stroke * 1.15, height: size * 0.24, backgroundColor: color, borderRadius: 1 }} />
            <View style={{ width: stroke * 1.15, height: size * 0.46, backgroundColor: color, borderRadius: 1 }} />
            <View style={{ width: stroke * 1.15, height: size * 0.34, backgroundColor: color, borderRadius: 1 }} />
          </View>
        </View>
      );
    }

    case 'sliders': {
      return (
        <View style={[styles.box, { width: size, height: size, gap: size * 0.18 }]}>
          {[0.25, 0.7, 0.4].map((pos, idx) => (
            <View key={idx} style={{ width: size * 0.8, height: stroke, backgroundColor: color, borderRadius: 1, justifyContent: 'center' }}>
              <View
                style={{
                  position: 'absolute',
                  left: `${pos * 75}%`,
                  width: size * 0.22,
                  height: size * 0.22,
                  borderRadius: 99,
                  backgroundColor: color,
                }}
              />
            </View>
          ))}
        </View>
      );
    }

    case 'shield': {
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View
            style={{
              width: size * 0.7,
              height: size * 0.8,
              borderWidth: stroke,
              borderColor: color,
              borderTopLeftRadius: 3,
              borderTopRightRadius: 3,
              borderBottomLeftRadius: size * 0.4,
              borderBottomRightRadius: size * 0.4,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View style={{ width: size * 0.2, height: size * 0.2, borderRadius: 99, backgroundColor: color }} />
          </View>
        </View>
      );
    }

    case 'camera': {
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View
            style={{
              width: size * 0.34,
              height: size * 0.12,
              backgroundColor: color,
              borderTopLeftRadius: 2,
              borderTopRightRadius: 2,
              marginBottom: -stroke * 0.3,
            }}
          />
          <View
            style={{
              width: size * 0.84,
              height: size * 0.58,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 4,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: size * 0.28,
                height: size * 0.28,
                borderRadius: 99,
                borderWidth: stroke,
                borderColor: color,
              }}
            />
          </View>
        </View>
      );
    }

    case 'scan': {
      const cSize = size * 0.26;
      const boxSize = size * 0.82;
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View style={{ width: boxSize, height: boxSize, justifyContent: 'center', alignItems: 'center' }}>
            <View style={{ position: 'absolute', top: 0, left: 0, width: cSize, height: cSize, borderTopWidth: stroke, borderLeftWidth: stroke, borderColor: color }} />
            <View style={{ position: 'absolute', top: 0, right: 0, width: cSize, height: cSize, borderTopWidth: stroke, borderRightWidth: stroke, borderColor: color }} />
            <View style={{ position: 'absolute', bottom: 0, left: 0, width: cSize, height: cSize, borderBottomWidth: stroke, borderLeftWidth: stroke, borderColor: color }} />
            <View style={{ position: 'absolute', bottom: 0, right: 0, width: cSize, height: cSize, borderBottomWidth: stroke, borderRightWidth: stroke, borderColor: color }} />
            <View style={{ width: size * 0.26, height: size * 0.26, borderRadius: 99, borderWidth: stroke, borderColor: color }} />
          </View>
        </View>
      );
    }

    case 'check': {
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View
            style={{
              width: size * 0.56,
              height: size * 0.32,
              borderLeftWidth: stroke * 1.15,
              borderBottomWidth: stroke * 1.15,
              borderColor: color,
              transform: [{ rotate: '-45deg' }, { translateY: -size * 0.06 }],
            }}
          />
        </View>
      );
    }

    case 'x': {
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View style={{ position: 'absolute', width: size * 0.68, height: stroke * 1.1, backgroundColor: color, borderRadius: 2, transform: [{ rotate: '45deg' }] }} />
          <View style={{ position: 'absolute', width: size * 0.68, height: stroke * 1.1, backgroundColor: color, borderRadius: 2, transform: [{ rotate: '-45deg' }] }} />
        </View>
      );
    }

    case 'alert': {
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View
            style={{
              width: size * 0.84,
              height: size * 0.84,
              borderRadius: 99,
              borderWidth: stroke,
              borderColor: color,
              alignItems: 'center',
              justifyContent: 'center',
              gap: size * 0.08,
            }}
          >
            <View style={{ width: stroke * 1.1, height: size * 0.26, backgroundColor: color, borderRadius: 1 }} />
            <View style={{ width: stroke * 1.2, height: stroke * 1.2, backgroundColor: color, borderRadius: 99 }} />
          </View>
        </View>
      );
    }

    case 'plus': {
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View style={{ position: 'absolute', width: size * 0.66, height: stroke * 1.15, backgroundColor: color, borderRadius: 1 }} />
          <View style={{ position: 'absolute', width: stroke * 1.15, height: size * 0.66, backgroundColor: color, borderRadius: 1 }} />
        </View>
      );
    }

    case 'search': {
      const lens = size * 0.56;
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View
            style={{
              width: lens,
              height: lens,
              borderRadius: 99,
              borderWidth: stroke,
              borderColor: color,
              transform: [{ translateX: -size * 0.08 }, { translateY: -size * 0.08 }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              width: size * 0.3,
              height: stroke * 1.1,
              backgroundColor: color,
              borderRadius: 1,
              bottom: size * 0.16,
              right: size * 0.12,
              transform: [{ rotate: '45deg' }],
            }}
          />
        </View>
      );
    }

    case 'chevronRight': {
      const arm = size * 0.38;
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View
            style={{
              width: arm,
              height: arm,
              borderTopWidth: stroke * 1.15,
              borderRightWidth: stroke * 1.15,
              borderColor: color,
              transform: [{ rotate: '45deg' }, { translateX: -size * 0.05 }],
            }}
          />
        </View>
      );
    }

    case 'chevronLeft': {
      const arm = size * 0.38;
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View
            style={{
              width: arm,
              height: arm,
              borderBottomWidth: stroke * 1.15,
              borderLeftWidth: stroke * 1.15,
              borderColor: color,
              transform: [{ rotate: '45deg' }, { translateX: size * 0.05 }],
            }}
          />
        </View>
      );
    }

    case 'arrowLeft': {
      const arm = size * 0.34;
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View style={{ width: size * 0.64, height: stroke * 1.1, backgroundColor: color, borderRadius: 1 }} />
          <View
            style={{
              position: 'absolute',
              left: size * 0.2,
              width: arm,
              height: arm,
              borderBottomWidth: stroke * 1.1,
              borderLeftWidth: stroke * 1.1,
              borderColor: color,
              transform: [{ rotate: '45deg' }],
            }}
          />
        </View>
      );
    }

    case 'download': {
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View style={{ width: stroke * 1.1, height: size * 0.44, backgroundColor: color, borderRadius: 1 }} />
          <View
            style={{
              width: size * 0.3,
              height: size * 0.3,
              borderRightWidth: stroke * 1.1,
              borderBottomWidth: stroke * 1.1,
              borderColor: color,
              transform: [{ rotate: '45deg' }, { translateY: -size * 0.14 }],
            }}
          />
          <View
            style={{
              width: size * 0.72,
              height: size * 0.18,
              borderLeftWidth: stroke,
              borderRightWidth: stroke,
              borderBottomWidth: stroke,
              borderColor: color,
              borderBottomLeftRadius: 2,
              borderBottomRightRadius: 2,
            }}
          />
        </View>
      );
    }

    case 'trash': {
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View style={{ width: size * 0.32, height: stroke, backgroundColor: color, marginBottom: 1.5, borderRadius: 1 }} />
          <View style={{ width: size * 0.76, height: stroke, backgroundColor: color, marginBottom: 1.5, borderRadius: 1 }} />
          <View
            style={{
              width: size * 0.58,
              height: size * 0.52,
              borderWidth: stroke,
              borderTopWidth: 0,
              borderColor: color,
              borderBottomLeftRadius: 3,
              borderBottomRightRadius: 3,
            }}
          />
        </View>
      );
    }

    case 'refresh': {
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View
            style={{
              width: size * 0.7,
              height: size * 0.7,
              borderRadius: 99,
              borderWidth: stroke,
              borderColor: color,
              borderRightColor: 'transparent',
            }}
          />
        </View>
      );
    }

    case 'clock': {
      return (
        <View style={[styles.box, { width: size, height: size }]}>
          <View
            style={{
              width: size * 0.8,
              height: size * 0.8,
              borderRadius: 99,
              borderWidth: stroke,
              borderColor: color,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View style={{ width: stroke, height: size * 0.24, backgroundColor: color, transform: [{ translateY: -size * 0.08 }] }} />
            <View style={{ position: 'absolute', width: size * 0.2, height: stroke, backgroundColor: color, transform: [{ translateX: size * 0.08 }] }} />
          </View>
        </View>
      );
    }
  }
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
