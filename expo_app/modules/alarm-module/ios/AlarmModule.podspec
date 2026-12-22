Pod::Spec.new do |s|
  s.name           = 'AlarmModule'
  s.version        = '1.0.0'
  s.summary        = 'Native study alarms'
  s.description    = 'Schedules and handles study alarms.'
  s.license        = { :type => 'UNLICENSED' }
  s.author         = 'Learning Alarm'
  s.homepage       = 'https://expo.dev'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => 'https://github.com/aphyrince/learning_alarm.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AVFoundation', 'CoreHaptics', 'MediaPlayer'
  s.source_files = '**/*.{h,m,swift}'
end
