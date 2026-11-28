import 'dart:ui';
import 'package:flutter/material.dart';
import 'finsync_theme.dart';

/// Ambient EthSwitch mesh gradient backdrop for Liquid Glass surfaces.
class EthSwitchBackground extends StatelessWidget {
  final Widget child;

  const EthSwitchBackground({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color(0xFF171E3D),
            Color(0xFF0F142A),
            FinSyncTheme.background,
          ],
          stops: [0.0, 0.58, 1.0],
        ),
      ),
      child: Stack(
        children: [
          Positioned(
            top: -90,
            left: -60,
            child: _AmbientGlow(
              size: 280,
              color: FinSyncTheme.primary.withValues(alpha: 0.24),
            ),
          ),
          Positioned(
            top: 180,
            right: -90,
            child: _AmbientGlow(
              size: 240,
              color: FinSyncTheme.accentCyan.withValues(alpha: 0.10),
            ),
          ),
          Positioned(
            bottom: -70,
            left: 20,
            child: _AmbientGlow(
              size: 240,
              color: FinSyncTheme.primary.withValues(alpha: 0.12),
            ),
          ),
          child,
        ],
      ),
    );
  }
}

class _AmbientGlow extends StatelessWidget {
  final double size;
  final Color color;

  const _AmbientGlow({required this.size, required this.color});

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: RadialGradient(
            colors: [color, color.withValues(alpha: 0.0)],
          ),
        ),
      ),
    );
  }
}

/// Multi-layer translucent Liquid Glass card with specular rim highlight.
class LiquidGlassCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final bool selected;
  final double borderRadius;
  final VoidCallback? onTap;

  const LiquidGlassCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.selected = false,
    this.borderRadius = 24,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(borderRadius);
    final card = ClipRRect(
      borderRadius: radius,
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 22, sigmaY: 22),
        child: Container(
          padding: padding,
          decoration: BoxDecoration(
            borderRadius: radius,
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [
                Colors.white.withValues(alpha: 0.15),
                Colors.white.withValues(alpha: 0.05),
              ],
            ),
            border: Border.all(
              color: selected
                  ? FinSyncTheme.primary.withValues(alpha: 0.88)
                  : Colors.white.withValues(alpha: 0.24),
              width: selected ? 1.5 : 1.0,
            ),
            boxShadow: [
              BoxShadow(
                color: selected
                    ? FinSyncTheme.primary.withValues(alpha: 0.20)
                    : Colors.black.withValues(alpha: 0.24),
                blurRadius: selected ? 24 : 28,
                offset: const Offset(0, 10),
              ),
            ],
          ),
          child: child,
        ),
      ),
    );

    if (onTap == null) return card;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: radius,
        onTap: onTap,
        child: card,
      ),
    );
  }
}

/// Pill-shaped Liquid Glass status chip.
class LiquidGlassChip extends StatelessWidget {
  final String label;
  final Color color;
  final Color? backgroundColor;

  const LiquidGlassChip({
    super.key,
    required this.label,
    this.color = Colors.white,
    this.backgroundColor,
  });

  factory LiquidGlassChip.ok(String label) => LiquidGlassChip(
        label: label,
        color: FinSyncTheme.successGreen,
        backgroundColor: FinSyncTheme.successGreen.withValues(alpha: 0.16),
      );

  factory LiquidGlassChip.warn(String label) => LiquidGlassChip(
        label: label,
        color: const Color(0xFFFF9B5E),
        backgroundColor: FinSyncTheme.primary.withValues(alpha: 0.22),
      );

  factory LiquidGlassChip.error(String label) => LiquidGlassChip(
        label: label,
        color: FinSyncTheme.errorRed,
        backgroundColor: FinSyncTheme.errorRed.withValues(alpha: 0.18),
      );

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 4),
      decoration: BoxDecoration(
        color: backgroundColor ?? Colors.white.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.35), width: 1),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: color,
          fontSize: 12,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

/// Pill-shaped primary or frosted secondary Liquid Glass button.
class LiquidGlassButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool secondary;
  final IconData? icon;

  const LiquidGlassButton({
    super.key,
    required this.label,
    this.onPressed,
    this.secondary = false,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    final disabled = onPressed == null;
    return Opacity(
      opacity: disabled ? 0.5 : 1.0,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(999),
          onTap: onPressed,
          child: Ink(
            height: 50,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(999),
              gradient: secondary
                  ? null
                  : const LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [Color(0xFFFF8B3D), FinSyncTheme.primary],
                    ),
              color: secondary ? Colors.white.withValues(alpha: 0.10) : null,
              border: secondary
                  ? Border.all(color: Colors.white.withValues(alpha: 0.32))
                  : null,
              boxShadow: secondary
                  ? null
                  : [
                      BoxShadow(
                        color: FinSyncTheme.primary.withValues(alpha: 0.35),
                        blurRadius: 18,
                        offset: const Offset(0, 6),
                      ),
                    ],
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (icon != null) ...[
                  Icon(
                    icon,
                    size: 18,
                    color: secondary ? Colors.white : const Color(0xFF0F142A),
                  ),
                  const SizedBox(width: 8),
                ],
                Text(
                  label,
                  style: TextStyle(
                    color: secondary ? Colors.white : const Color(0xFF0F142A),
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class LiquidGlassNavItem {
  final IconData icon;
  final String label;

  const LiquidGlassNavItem({required this.icon, required this.label});
}

/// Frosted Liquid Glass bottom navigation bar matching designs/*.dc.html (.tabs).
class LiquidGlassBottomBar extends StatelessWidget {
  final int currentIndex;
  final ValueChanged<int> onTap;
  final List<LiquidGlassNavItem> items;

  const LiquidGlassBottomBar({
    super.key,
    required this.currentIndex,
    required this.onTap,
    required this.items,
  });

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 28, sigmaY: 28),
        child: Container(
          padding: const EdgeInsets.fromLTRB(10, 8, 10, 14),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [
                Colors.white.withValues(alpha: 0.14),
                Colors.white.withValues(alpha: 0.06),
              ],
            ),
            border: Border(
              top: BorderSide(color: Colors.white.withValues(alpha: 0.24)),
            ),
          ),
          child: Row(
            children: [
              for (int i = 0; i < items.length; i++)
                Expanded(
                  child: GestureDetector(
                    onTap: () => onTap(i),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      decoration: BoxDecoration(
                        color: i == currentIndex
                            ? FinSyncTheme.primary.withValues(alpha: 0.14)
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            items[i].icon,
                            size: 20,
                            color: i == currentIndex ? FinSyncTheme.primary : FinSyncTheme.textMuted,
                          ),
                          const SizedBox(height: 2),
                          Text(
                            items[i].label,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: i == currentIndex ? FontWeight.w700 : FontWeight.w400,
                              color: i == currentIndex ? FinSyncTheme.primary : FinSyncTheme.textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
